import { build } from "astro";

process.env.ASTRO_TELEMETRY_DISABLED = "1";
const [major, minor, patch] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && (minor < 23 || (minor === 23 && patch < 4))))
  throw new Error(
    "Astro authoring requires Node.js >=22.23.4; use a supported Node LTS.",
  );

await build({ root: new URL("../", import.meta.url) });
