import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const host = process.env.TAURI_DEV_HOST;

// Browser-only mock harness (dev/mock-tauri): MOCK_TAURI=1 pnpm vite
const mockTauri = process.env.MOCK_TAURI === "1";
const mockDir = fileURLToPath(new URL("./dev/mock-tauri/", import.meta.url));

export default defineConfig(async () => ({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  ...(mockTauri
    ? {
        resolve: {
          alias: {
            "@tauri-apps/api/core": mockDir + "core.ts",
            "@tauri-apps/api/event": mockDir + "event.ts",
            "@tauri-apps/plugin-dialog": mockDir + "dialog.ts",
            "@tauri-apps/plugin-opener": mockDir + "opener.ts",
          },
        },
      }
    : {}),
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
