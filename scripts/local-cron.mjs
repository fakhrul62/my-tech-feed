// In local development, wrangler doesn't fire cron triggers by itself.
// This calls the Worker's test endpoint once a minute, like Cloudflare does in production.
const URL_ = "http://127.0.0.1:8787/__scheduled?cron=*+*+*+*+*";
const tick = async () => {
  try {
    const r = await fetch(URL_);
    console.log(new Date().toLocaleTimeString(), "collector run:", r.status);
  } catch {
    console.log(new Date().toLocaleTimeString(), "waiting for the API to start...");
  }
};
setTimeout(tick, 8000);
setInterval(tick, 60000);
