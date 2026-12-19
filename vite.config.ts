import { defineConfig } from "vite";

/** Only what runs in browsers is built. The server runs from its sources. */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist/client",
    manifest: true,
    target: "baseline-widely-available",
    // The server writes the tags for them, with those for the language and the page.
    modulePreload: { polyfill: false },
    rolldownOptions: { input: ["src/customer/main.ts", "src/staff/main.ts"] },
  },
});
