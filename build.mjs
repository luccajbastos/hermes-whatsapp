import { build } from "esbuild";
import { cpSync, existsSync, rmSync } from "node:fs";

for (const d of ["dist/ext", "dist/pwa"]) rmSync(d, { recursive: true, force: true }); // dist/pacotes stays
// HWA_URL / HWA_AGENT (set by `npm run pacote`): the default agent of a client's copy
const define = {};
if (process.env.HWA_URL) define.__HWA_DEFAULT_URL__ = JSON.stringify(process.env.HWA_URL);
if (process.env.HWA_AGENT) define.__HWA_DEFAULT_NAME__ = JSON.stringify(process.env.HWA_AGENT);
const common = { bundle: true, format: "esm", target: "chrome120", sourcemap: false, logLevel: "warning", define, minifySyntax: Object.keys(define).length > 0 }; // a client build drops the unused default

// Extension: worker + options as modules; the content script is a classic script (IIFE).
await build({ ...common, entryPoints: { background: "src/ext/background.ts", options: "src/ext/options.ts" }, outdir: "dist/ext" });
await build({ ...common, format: "iife", entryPoints: { content: "src/ext/content.ts" }, outdir: "dist/ext" });
cpSync("ext", "dist/ext", { recursive: true });

// Phone PWA
if (existsSync("src/pwa/main.ts")) {
  await build({ ...common, entryPoints: { main: "src/pwa/main.ts" }, outdir: "dist/pwa" });
  cpSync("pwa", "dist/pwa", { recursive: true });
}
console.log("build ok");
