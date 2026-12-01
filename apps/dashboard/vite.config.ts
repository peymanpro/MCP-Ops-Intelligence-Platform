import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/dashboard/",
  build: {
    outDir: "../../public/dashboard",
    emptyOutDir: true,
    sourcemap: false
  },
  server: {
    port: 4173,
    proxy: {
      "/api/dashboard": "http://localhost:3000",
      "/api/host": "http://localhost:3001"
    }
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "server/**/*.test.ts"]
  }
});