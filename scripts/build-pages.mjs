// Packages the API for Cloudflare Pages: dist/_worker.js (the Worker code) and dist/_routes.json
// (only /api/* runs code; every other path is served as a static file, with index.html for app routes).
import { build } from "esbuild";
import fs from "node:fs";

await build({
  entryPoints: ["worker/index.ts"],
  outfile: "dist/_worker.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  platform: "browser",
  conditions: ["workerd", "worker", "browser"],
  minify: false,
  logLevel: "warning",
});
fs.writeFileSync("dist/_routes.json", JSON.stringify({ version: 1, include: ["/api/*"], exclude: [] }, null, 2));
console.log("dist/_worker.js and dist/_routes.json written");
