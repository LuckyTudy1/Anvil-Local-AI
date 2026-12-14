import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const API_PORT = process.env.PORT || 8787;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    allowedHosts: [".app.github.dev"], // GitHub Codespaces forwarded URLs
    proxy: { "/api": { target: `http://localhost:${API_PORT}`, changeOrigin: false } },
  },
});
