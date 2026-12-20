// Builds and deploys everything to Cloudflare:
//   1. the website + API to the Pages project "my-tech-feed" (https://my-tech-feed.pages.dev)
//   2. the background collector Worker "my-tech-feed-collector" (cron every minute, no public address)
import { execSync } from "node:child_process";

const run = (cmd, cwd = ".") => { console.log(`\n> ${cmd}`); execSync(cmd, { stdio: "inherit", cwd, env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } }); };
run("npm run build");
run("node scripts/build-pages.mjs");
run("npx wrangler pages deploy --branch main --commit-dirty=true", "deploy/pages");
run("npx wrangler deploy -c deploy/collector/wrangler.jsonc");
console.log("\nDeployed: https://my-tech-feed.pages.dev");
