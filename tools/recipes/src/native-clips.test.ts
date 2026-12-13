import { describe, expect, test } from "bun:test";
import { dirname } from "node:path";
import { existsSync } from "node:fs";
import {
  clipCaptions,
  createNativeClips,
  readClipPlan,
} from "./native-clips.ts";
import type { MediaRunner } from "./native-clips.ts";
import { NATIVE_STEP_VIDEO_UI_KEYS, UI_KEYS } from "./types.ts";
import type { RecipeData, VideoCaptions } from "./types.ts";

function fixture(): RecipeData {
  return {
    schemaVersion: 1,
    id: "native-test",
    defaultLocale: "he",
    locales: {
      he: {
        dir: "rtl",
        ui: Object.fromEntries(
          [...UI_KEYS, ...NATIVE_STEP_VIDEO_UI_KEYS].map((key) => [key, key]),
        ),
      },
    },
    title: { he: "Synthetic native recipe" },
    description: { he: "Offline fixture" },
    source: { url: "https://example.com/recipe" },
    video: {
      label: { he: "Original video" },
      sourceUrl: "https://example.com/reel",
      src: "data:video/mp4;base64,c291cmNl",
      poster: "data:image/jpeg;base64,cG9zdGVy",
    },
    gallery: [],
    facts: [],
    ingredientGroups: [
      {
        id: "ingredients",
        items: [{ id: "flour", text: { he: "1 cup flour" }, offerIds: [] }],
      },
    ],
    steps: ["mix", "finish"].map((id) => ({
      id,
      text: { he: id },
      timing: { min: 5, max: 5, estimated: true },
    })),
  };
}
const plan = {
  mix: {
    startSeconds: 0,
    endSeconds: 2,
    evidence: { he: "Verified mixing frames" },
  },
  finish: {
    startSeconds: 2,
    endSeconds: 4,
    evidence: { he: "Verified finished dish" },
    note: { he: "Finished result, not the unshown action" },
  },
};

function fakeTools() {
  const commands: string[][] = [];
  const durations = new Map<string, number>();
  const run: MediaRunner = async (command) => {
    commands.push(command);
    const output = command.at(-1);
    if (!output) throw new Error("Missing media output");
    if (command[0] === "ffprobe")
      return JSON.stringify({
        format: { duration: String(durations.get(output) ?? 4) },
        streams: [{ codec_type: "video" }],
      });
    if (output.endsWith(".mp4")) {
      const start = command[command.indexOf("-ss") + 1];
      const duration = Number(command[command.indexOf("-t") + 1]);
      durations.set(output, duration);
      await Bun.write(output, `synthetic clip ${start} ${duration}`);
    } else await Bun.write(output, "synthetic poster");
    return "";
  };
  return { run, commands };
}

describe("native clip authoring", () => {
  test("generates distinct bounded clips and posters, retains evidence and removes the full-video payload", async () => {
    const input = fixture();
    const original = structuredClone(input);
    const tools = fakeTools();
    const result = await createNativeClips(input, plan, undefined, tools.run);
    expect(result.video?.src).toBeUndefined();
    expect(result.video?.sourceUrl).toBe(original.video?.sourceUrl);
    expect(result.video?.native?.durationSeconds).toBe(4);
    expect(result.steps.map((step) => step.videoClip?.durationSeconds)).toEqual(
      [2, 2],
    );
    expect(result.steps[0]?.videoClip?.src).not.toBe(
      result.steps[1]?.videoClip?.src,
    );
    expect(result.steps[1]?.videoClip?.note).toEqual(plan.finish.note);
    expect(result.steps[0]?.videoRange).toEqual(plan.mix);
    expect(result.steps.map((step) => step.timing)).toEqual(
      original.steps.map((step) => step.timing),
    );
    expect(input).toEqual(original);
    const trims = tools.commands.filter((command) => command.includes("-ss"));
    expect(trims.map((command) => command[command.indexOf("-ss") + 1])).toEqual(
      ["0", "2"],
    );
    expect(trims.map((command) => command[command.indexOf("-t") + 1])).toEqual([
      "2",
      "2",
    ]);
    const source = tools.commands[0]?.at(-1);
    expect(source && existsSync(dirname(source))).toBe(false);
  });
  test("rejects incomplete, unknown and invalid mappings before creating media", () => {
    expect(() => readClipPlan({ mix: plan.mix }, fixture())).toThrow(
      "clips.finish",
    );
    expect(() => readClipPlan({ ...plan, extra: plan.mix }, fixture())).toThrow(
      "unknown field",
    );
    expect(() =>
      readClipPlan(
        { ...plan, mix: { ...plan.mix, startSeconds: -1 } },
        fixture(),
      ),
    ).toThrow("startSeconds");
    expect(() =>
      readClipPlan({ ...plan, mix: { ...plan.mix, evidence: {} } }, fixture()),
    ).toThrow("evidence.he");
  });
  test("checks real source bounds and preserves input when tools fail", async () => {
    const input = fixture();
    const original = structuredClone(input);
    const tools = fakeTools();
    await expect(
      createNativeClips(
        input,
        { ...plan, finish: { ...plan.finish, endSeconds: 5 } },
        undefined,
        tools.run,
      ),
    ).rejects.toThrow("exceeds");
    expect(tools.commands.some((command) => command[0] === "ffmpeg")).toBe(
      false,
    );
    const failing: MediaRunner = async (command) => {
      if (command[0] === "ffmpeg") throw new Error("Encoder failed");
      return tools.run(command);
    };
    await expect(
      createNativeClips(input, plan, undefined, failing),
    ).rejects.toThrow("Encoder failed");
    expect(input).toEqual(original);
    for (const command of tools.commands) {
      const source = command.at(-1);
      if (source) expect(existsSync(dirname(source))).toBe(false);
    }
  });
  test("rejects malformed probe data and mismatched encoded clip durations", async () => {
    await expect(
      createNativeClips(fixture(), plan, undefined, async () =>
        JSON.stringify({
          format: { duration: true },
          streams: [{ codec_type: "video" }],
        }),
      ),
    ).rejects.toThrow("ffprobe.format.duration");
    const tools = fakeTools();
    const wrongDuration: MediaRunner = async (command) => {
      if (command[0] === "ffprobe" && !command.at(-1)?.endsWith("source.mp4"))
        return JSON.stringify({
          format: { duration: "1" },
          streams: [{ codec_type: "video" }],
        });
      return tools.run(command);
    };
    await expect(
      createNativeClips(fixture(), plan, undefined, wrongDuration),
    ).rejects.toThrow("encoded clip duration");
  });
  test("preserves available captions during regeneration and rejects unrebased range changes", async () => {
    const input = fixture();
    if (!input.video) throw new Error("Missing fixture video");
    input.video.captions = {
      language: "en",
      label: { he: "Source captions" },
      src: `data:text/vtt;base64,${Buffer.from("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nMix and finish\n").toString("base64")}`,
    };
    const encoded = await createNativeClips(
      input,
      plan,
      undefined,
      fakeTools().run,
    );
    if (!encoded.video) throw new Error("Missing encoded video");
    encoded.video.src = input.video.src;
    encoded.video.poster = input.video.poster;
    const regenerated = await createNativeClips(
      encoded,
      plan,
      undefined,
      fakeTools().run,
    );
    expect(regenerated.steps.map((step) => step.videoClip?.captions)).toEqual(
      encoded.steps.map((step) => step.videoClip?.captions),
    );
    await expect(
      createNativeClips(
        encoded,
        {
          ...plan,
          finish: { ...plan.finish, startSeconds: 1 },
        },
        undefined,
        fakeTools().run,
      ),
    ).rejects.toThrow("requires the original video.captions");
  });
});

describe("native clip captions", () => {
  const track: VideoCaptions = {
    src: `data:text/vtt;base64,${Buffer.from("WEBVTT\n\nfirst\n00:00:00.500 --> 00:00:02.500 align:start\nFirst cue\n\n00:00:02.000 --> 00:00:05.000\nSecond cue\n\n00:00:06.000 --> 00:00:07.000\nOutside\n").toString("base64")}`,
    language: "en",
    label: { he: "Source captions" },
  };
  test("clips overlapping cues, shifts timestamps and preserves text and settings", () => {
    const result = clipCaptions(track, {
      startSeconds: 1,
      endSeconds: 4,
      evidence: {},
    });
    const text = Buffer.from(
      result?.src.split(",")[1] ?? "",
      "base64",
    ).toString("utf8");
    expect(text).toContain(
      "00:00:00.000 --> 00:00:01.500 align:start\nFirst cue",
    );
    expect(text).toContain("00:00:01.000 --> 00:00:03.000\nSecond cue");
    expect(text).not.toContain("Outside");
    expect(result?.language).toBe(track.language);
    expect(result?.label).toEqual(track.label);
    expect(
      clipCaptions(track, { startSeconds: 8, endSeconds: 10, evidence: {} }),
    ).toBeUndefined();
  });
  test("reports malformed tracks and unsupported timestamp maps explicitly", () => {
    const invalid = (text: string) => ({
      ...track,
      src: `data:text/vtt;base64,${Buffer.from(text).toString("base64")}`,
    });
    expect(() => clipCaptions(invalid("not captions"), plan.mix)).toThrow(
      "WEBVTT header",
    );
    expect(() =>
      clipCaptions(invalid("WEBVTT\n\ninvalid cue"), plan.mix),
    ).toThrow("Malformed");
    expect(() =>
      clipCaptions(
        invalid("WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:0"),
        plan.mix,
      ),
    ).toThrow("Normalize");
  });
});
