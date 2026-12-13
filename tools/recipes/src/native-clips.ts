import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import {
  object,
  parseRecipe,
  parseVideoRange,
  readLocalized,
  string,
} from "./data.ts";
import { NATIVE_STEP_VIDEO_UI_KEYS } from "./types.ts";
import type { RecipeData, VideoCaptions, VideoRange } from "./types.ts";

export type MediaRunner = (command: string[]) => Promise<string>;
const MAX_SOURCE_BYTES = 64 * 1024 * 1024;
const MAX_CLIP_BYTES = 8 * 1024 * 1024;

async function readOutput(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 1024 * 1024)
        throw new Error("Media tool output exceeded 1 MiB");
      chunks.push(next.value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    reader.releaseLock();
  }
}

async function runMedia(command: string[]) {
  const controller = new AbortController();
  const process = Bun.spawn(command, {
    cwd: import.meta.dir,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    signal: controller.signal,
  });
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const [code, stdout, stderr] = await Promise.all([
      process.exited,
      readOutput(process.stdout),
      readOutput(process.stderr),
    ]);
    if (code !== 0)
      throw new Error(
        `${command[0]} ${controller.signal.aborted ? "timed out" : `failed (${code})`}: ${stderr.trim().slice(0, 4000)}`,
      );
    return stdout;
  } catch (error) {
    controller.abort();
    await process.exited;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function readClipPlan(value: unknown, data: RecipeData) {
  const raw = object(
    value,
    "clips",
    data.steps.map((step) => step.id),
  );
  const locales = Object.keys(data.locales);
  return data.steps.map((step) => {
    const path = `clips.${step.id}`;
    const entry = object(raw[step.id], path, [
      "startSeconds",
      "endSeconds",
      "evidence",
      "note",
    ]);
    const { note, ...range } = entry;
    return {
      range: parseVideoRange(range, path, locales),
      note:
        note === undefined
          ? undefined
          : readLocalized(note, `${path}.note`, locales),
    };
  });
}

function cueTime(value: string) {
  const parts = value.split(":");
  const seconds = Number(parts.pop());
  const minutes = Number(parts.pop());
  const hours = parts.length ? Number(parts.pop()) : 0;
  if (
    ![hours, minutes, seconds].every(Number.isFinite) ||
    minutes >= 60 ||
    seconds >= 60
  )
    throw new Error(`Invalid WebVTT timestamp: ${value}`);
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

function timestamp(milliseconds: number) {
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor(milliseconds / 60_000) % 60;
  const seconds = Math.floor(milliseconds / 1000) % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(milliseconds % 1000).padStart(3, "0")}`;
}

export function clipCaptions(
  track: VideoCaptions,
  range: VideoRange,
): VideoCaptions | undefined {
  const text = Buffer.from(
    track.src.slice(track.src.indexOf(",") + 1),
    "base64",
  )
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n");
  const blocks = text.trimEnd().split(/\n{2,}/);
  const header = blocks.shift();
  if (!header || !/^WEBVTT(?:[ \t].*)?(?:\n|$)/.test(header))
    throw new Error("Captions must have a valid WEBVTT header");
  if (header.includes("X-TIMESTAMP-MAP"))
    throw new Error(
      "Normalize X-TIMESTAMP-MAP captions to source-video time before clipping",
    );
  const output = [header];
  let cues = 0;
  for (const block of blocks) {
    if (/^(STYLE|REGION)(?:\n|$)/.test(block)) {
      output.push(block);
      continue;
    }
    if (/^NOTE(?:[ \t\n]|$)/.test(block)) continue;
    const lines = block.split("\n");
    const index = lines.findIndex((line) => line.includes("-->"));
    const timing = lines[index]?.match(
      /^((?:\d{2,}:)?\d{2}:\d{2}\.\d{3}) --> ((?:\d{2,}:)?\d{2}:\d{2}\.\d{3})([ \t].*)?$/,
    );
    if ((index !== 0 && index !== 1) || !timing?.[1] || !timing[2])
      throw new Error("Malformed WebVTT cue; captions were not clipped");
    const originalStart = cueTime(timing[1]);
    const originalEnd = cueTime(timing[2]);
    if (originalEnd <= originalStart)
      throw new Error("WebVTT cue end must follow its start");
    const start = Math.max(originalStart, range.startSeconds * 1000);
    const end = Math.min(originalEnd, range.endSeconds * 1000);
    if (end <= start) continue;
    lines[index] =
      `${timestamp(start - range.startSeconds * 1000)} --> ${timestamp(end - range.startSeconds * 1000)}${timing[3] ?? ""}`;
    output.push(lines.join("\n"));
    cues++;
  }
  return cues
    ? {
        ...track,
        src: `data:text/vtt;base64,${Buffer.from(output.join("\n\n") + "\n").toString("base64")}`,
      }
    : undefined;
}

async function probe(path: string, run: MediaRunner) {
  const raw: unknown = JSON.parse(
    await run([
      "ffprobe",
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-show_entries",
      "format=duration:stream=codec_type",
      "-of",
      "json",
      path,
    ]),
  );
  const result = object(raw, "ffprobe");
  const format = object(result.format, "ffprobe.format");
  const duration = Number(string(format.duration, "ffprobe.format.duration"));
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error("ffprobe did not verify a finite positive video duration");
  if (
    !Array.isArray(result.streams) ||
    !result.streams.some(
      (stream) => object(stream, "ffprobe.stream").codec_type === "video",
    )
  )
    throw new Error("ffprobe did not find a video stream");
  return duration;
}

export async function createNativeClips(
  recipe: RecipeData,
  plan: unknown,
  sourcePath?: string,
  run: MediaRunner = runMedia,
) {
  const data = structuredClone(parseRecipe(recipe));
  if (!data.video?.sourceUrl || data.video.youtube)
    throw new Error(
      "Native clipping requires a non-YouTube video with a public sourceUrl",
    );
  for (const [locale, config] of Object.entries(data.locales))
    for (const key of NATIVE_STEP_VIDEO_UI_KEYS)
      string(config.ui[key], `locales.${locale}.ui.${key}`);
  const specifications = readClipPlan(plan, data);
  for (const [index, step] of data.steps.entries()) {
    const range = specifications[index]?.range;
    if (
      step.videoClip?.captions &&
      !data.video.captions &&
      (range?.startSeconds !== step.videoRange?.startSeconds ||
        range?.endSeconds !== step.videoRange?.endSeconds)
    )
      throw new Error(
        `${step.id}: changing a captioned range requires the original video.captions track`,
      );
  }
  const work = await mkdtemp(join(tmpdir(), "recipe-native-clips-"));
  try {
    let input: string;
    if (sourcePath) {
      input = resolve(sourcePath);
      if (![".mp4", ".webm"].includes(extname(input).toLowerCase()))
        throw new Error("Video input must be a local MP4 or WebM file");
    } else {
      if (!data.video.src)
        throw new Error("Provide --video with the local original source video");
      const payload = data.video.src.slice(data.video.src.indexOf(",") + 1);
      if (payload.length > Math.ceil(MAX_SOURCE_BYTES / 3) * 4)
        throw new Error("Source video exceeds the 64 MiB authoring limit");
      input = join(
        work,
        data.video.src.startsWith("data:video/mp4")
          ? "source.mp4"
          : "source.webm",
      );
      await Bun.write(input, Buffer.from(payload, "base64"));
    }
    if (!(await Bun.file(input).exists()))
      throw new Error("Source video does not exist");
    if (Bun.file(input).size > MAX_SOURCE_BYTES)
      throw new Error("Source video exceeds the 64 MiB authoring limit");
    const duration = await probe(input, run);
    if (
      data.video.native &&
      Math.abs(data.video.native.durationSeconds - duration) > 0.1
    )
      throw new Error(
        "Local video duration does not match the recorded original source",
      );
    for (const { range } of specifications)
      if (range.endSeconds > duration)
        throw new Error(
          "Clip range exceeds the verified source-video duration",
        );
    data.video.native = { durationSeconds: duration };
    let embeddedBytes = 0;
    for (const [index, step] of data.steps.entries()) {
      const specification = specifications[index];
      if (!specification) throw new Error(`Missing clip plan for ${step.id}`);
      const { range, note } = specification;
      const length = range.endSeconds - range.startSeconds;
      const clip = join(work, `${step.id}.mp4`);
      const poster = join(work, `${step.id}.jpg`);
      await run([
        "ffmpeg",
        "-nostdin",
        "-n",
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-ss",
        String(range.startSeconds),
        "-i",
        input,
        "-t",
        String(length),
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-sn",
        "-map_metadata",
        "-1",
        "-vf",
        "scale=w='min(480,iw)':h=-2",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "28",
        "-maxrate",
        "350k",
        "-bufsize",
        "700k",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "64k",
        "-movflags",
        "+faststart",
        clip,
      ]);
      const clipDuration = await probe(clip, run);
      if (Math.abs(clipDuration - length) > 0.1)
        throw new Error(
          `${step.id}: encoded clip duration does not match its source range`,
        );
      await run([
        "ffmpeg",
        "-nostdin",
        "-n",
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        clip,
        "-frames:v",
        "1",
        "-q:v",
        "3",
        poster,
      ]);
      embeddedBytes += Bun.file(clip).size + Bun.file(poster).size;
      if (embeddedBytes > MAX_CLIP_BYTES)
        throw new Error(
          "Native clips and posters exceed 8 MiB; use smaller clips before embedding",
        );
      step.videoRange = range;
      step.videoClip = {
        src: `data:video/mp4;base64,${Buffer.from(await Bun.file(clip).arrayBuffer()).toString("base64")}`,
        poster: `data:image/jpeg;base64,${Buffer.from(await Bun.file(poster).arrayBuffer()).toString("base64")}`,
        durationSeconds: clipDuration,
        captions: data.video.captions
          ? clipCaptions(data.video.captions, range)
          : step.videoClip?.captions,
        note,
      };
    }
    delete data.video.src;
    delete data.video.poster;
    delete data.video.captions;
    return parseRecipe(data);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
