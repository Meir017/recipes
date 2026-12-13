import type { VideoRange } from "./types.ts";

export function videoTimestamp(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

export function youtubeClipUrls(id: string, range: VideoRange) {
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
  embed.search = new URLSearchParams({
    start: String(range.startSeconds),
    end: String(range.endSeconds),
    autoplay: "0",
    playsinline: "1",
  }).toString();
  return {
    embed: embed.href,
    source: `https://www.youtube.com/watch?v=${id}&t=${range.startSeconds}s`,
  };
}

export const stepVideoStyles = `
      .recipe.recipe-with-video { display: block; }
      .recipe-with-video > .ingredients { margin-block-end: 32px; }
      .recipe-with-video > .ingredients ul { columns: 2; column-gap: 40px; }
      .recipe-with-video > .ingredients li { break-inside: avoid; }
      .step-with-video { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); align-items: start; gap: 24px; }
      .step-content, .step-clip { min-width: 0; }
      .step-clip { margin: 0; }
      .step-clip iframe { display: block; width: 100%; min-height: 200px; aspect-ratio: 16 / 9; border: 0; border-radius: 12px; background: var(--ingredients); }
      .step-clip figcaption { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-block-start: 8px; text-align: start; }
      @media (max-width: 760px) {
        .recipe-with-video > .ingredients ul { columns: auto; }
        ol .step-with-video { grid-template-columns: minmax(0, 1fr); gap: 16px; padding-inline-start: 0; }
        .step-with-video .step-content { padding-inline-start: 44px; }
      }
      @media print {
        .step-clip { display: none !important; }
        ol .step-with-video { display: block; padding-inline-start: 44px; }
        .step-with-video .step-content { padding-inline-start: 0; }
      }`;

export const nativeClipStyles = `
      .step-clip video { display: block; width: 100%; height: auto; min-block-size: 200px; max-block-size: min(360px, 80vh); object-fit: contain; border-radius: 12px; background: var(--ingredients); }
      .step-clip-note { flex-basis: 100%; margin: 0; font-size: 0.8rem; }`;
