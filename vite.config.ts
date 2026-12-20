import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development, the React app runs on Vite (port 5173) and API calls go to wrangler dev (port 8787).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8787" } },
  build: { outDir: "dist", emptyOutDir: true },
});
