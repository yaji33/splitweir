import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    global: "globalThis",
  },
  resolve: {
    alias: {
      buffer: "buffer",
    },
  },
  optimizeDeps: {
    include: ["buffer", "@stellar/stellar-sdk"],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@phosphor-icons")) return "icons";
          if (id.includes("motion")) return "motion";
          if (
            id.includes("@creit.tech/stellar-wallets-kit") ||
            id.includes("@albedo-link") ||
            id.includes("@lobstrco") ||
            id.includes("@creit.tech/xbull")
          ) {
            return "wallets";
          }
          if (id.includes("@stellar/stellar-base") || id.includes("node_modules/buffer")) {
            return "stellar-base";
          }
          if (id.includes("@stellar/stellar-sdk") || id.includes("@stellar/freighter-api")) {
            return "stellar-sdk";
          }
          if (id.includes("react-dom") || id.includes("/react/")) return "react";
          return undefined;
        },
      },
    },
  },
});
