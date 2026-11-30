// Astro settings. Fonts are downloaded at build time and served from this site.
import { defineConfig, fontProviders } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import { ordering } from "./src/data/ordering.ts";

// Adds the demo order page at /order/ only for `npm run dev`. Regular builds never include it.
const localOrderingDemo = {
  name: "local-ordering-demo",
  hooks: {
    "astro:config:setup": ({ command, injectRoute }) => {
      if (command === "dev" && ordering.localDemo) {
        injectRoute({ pattern: "/order", entrypoint: "./src/ordering-demo/OrderDemo.astro" });
      }
    },
  },
};

export default defineConfig({
  site: "https://espositosice.net",
  trailingSlash: "always", // keeps the same URLs as the old site, e.g. /freezer-rental/
  integrations: [sitemap(), localOrderingDemo],
  devToolbar: { enabled: !ordering.localDemo }, // it covers the bottom bar during the demo
  vite: { plugins: [tailwindcss()] },
  fonts: [
    { provider: fontProviders.google(), name: "Zilla Slab", cssVariable: "--font-zilla", weights: [500, 700], styles: ["normal"], fallbacks: ["Georgia", "serif"] },
    { provider: fontProviders.google(), name: "Public Sans", cssVariable: "--font-public", weights: ["400 800"], styles: ["normal"], fallbacks: ["system-ui", "sans-serif"] },
  ],
});
