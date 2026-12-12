import react from "@vitejs/plugin-react";
import { basename, dirname } from "node:path";
import { defineConfig } from "vite";

const api = process.env.API_URL ?? "http://localhost:8080";
// dev serves the kit as-is under /kit/ from a clone of virtual-office-kit; the build leaves it out, prod has its own kit service
const kitDir = process.env.KIT_DIR ?? "../virtual-office-kit/out/kit";
if (basename(kitDir) !== "kit") throw new Error(`KIT_DIR must be a folder named kit, got ${kitDir}`);

export default defineConfig(({ command }) => ({
  plugins: [react()],
  publicDir: command === "serve" ? dirname(kitDir) : false,
  server: {
    proxy: {
      "/api": api,
      "/ws": { target: api, ws: true },
    },
  },
}));
