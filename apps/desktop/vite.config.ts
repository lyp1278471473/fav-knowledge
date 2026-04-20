import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import electron from "vite-plugin-electron/simple";
import renderer from "vite-plugin-electron-renderer";

export default defineConfig({
  root: path.resolve(__dirname, "renderer"),
  publicDir: path.resolve(__dirname, "renderer/public"),
  server: {
    port: 5173
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "renderer/src"),
      "@shared": path.resolve(__dirname, "shared")
    }
  },
  build: {
    outDir: path.resolve(__dirname, "dist/renderer"),
    emptyOutDir: true
  },
  plugins: [
    react(),
    tailwindcss(),
    electron({
      main: {
        entry: path.resolve(__dirname, "electron/main/index.ts"),
        vite: {
          build: {
            outDir: path.resolve(__dirname, "renderer/dist-electron"),
            emptyOutDir: false,
            rollupOptions: {
              // Keep Playwright external so its lazy runtime deps resolve in Node.
              external: [
                "playwright",
                "playwright-core",
                "chromium-bidi",
                "../../generated/prisma/client"
              ]
            }
          }
        }
      },
      preload: {
        input: path.resolve(__dirname, "electron/preload/index.ts"),
        vite: {
          build: {
            outDir: path.resolve(__dirname, "renderer/dist-electron/preload"),
            emptyOutDir: false,
            rollupOptions: {
              output: {
                entryFileNames: "index.js"
              }
            }
          }
        }
      },
      renderer: {}
    }),
    renderer()
  ],
  optimizeDeps: {
    exclude: ["electron"]
  }
});
