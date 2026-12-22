import { defineConfig } from "vite";

import { browsers, material, smaller } from "./src/style/Bundling.ts";

/** Only what runs in browsers is built. The server runs from its sources. */
export default defineConfig({
  publicDir: false,
  // The files name each other by where they lie, as an installation may be below any path.
  base: "./",
  plugins: [material("components", "customer", "staff", "entrance"), smaller],
  build: {
    outDir: "dist/client",
    manifest: true,
    target: browsers,
    // The server writes the tags for them, with those for the language and the page.
    modulePreload: { polyfill: false },
    rolldownOptions: { input: ["src/components/Early.ts", "src/customer/main.ts", "src/staff/main.ts"] },
  },
});
