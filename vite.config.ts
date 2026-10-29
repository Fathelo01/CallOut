import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import path from "path"

// In development the API runs in `wrangler dev` (port 8787); Vite proxies to it
// so the browser sees one origin and the session cookie just works.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 8080,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/twilio": "http://127.0.0.1:8787",
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
    dedupe: ["react", "react-dom", "react-router-dom"],
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
})
