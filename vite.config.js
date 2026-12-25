import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },

  build: {
    target: "es2022",
    cssCodeSplit: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/three/")) return "three-vendor";
          if (id.includes("/framer-motion/")) return "motion-vendor";
          if (id.includes("/lucide-react/")) return "icons-vendor";
          if (id.includes("/katex/") || id.includes("/marked/") || id.includes("/dompurify/")) return "math-vendor";
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/react-router-dom/")) return "react-vendor";
        },
      },
    },
  },

  server: {
    host: '0.0.0.0', // Listen on all network interfaces
    ...(process.env.VITE_HMR_HOST ? {
      ws: {
        host: process.env.VITE_HMR_HOST,
        protocol: 'wss',
      },
    } : {}),
    // Allow tunnel and local domains
    allowedHosts: true,
  },
});
