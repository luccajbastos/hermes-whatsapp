import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
const common = { bundle: true, format: "esm", target: "chrome120", sourcemap: false, logLevel: "warning" };

await build({ ...common, entryPoints: { background: "src/ext/background.ts", options: "src/ext/options.ts" }, outdir: "dist/ext" });
// content scripts are classic scripts: wrap in an IIFE
await build({ ...common, format: "iife", entryPoints: { content: "src/ext/content.ts" }, outdir: "dist/ext" });
mkdirSync("dist/ext", { recursive: true });
cpSync("ext", "dist/ext", { recursive: true });

try {
  await build({ ...common, entryPoints: { main: "src/pwa/main.ts" }, outdir: "dist/pwa" });
  cpSync("pwa", "dist/pwa", { recursive: true });
} catch (e) {
  if (!String(e).includes("src/pwa/main.ts")) throw e;
}
console.log("build ok");
