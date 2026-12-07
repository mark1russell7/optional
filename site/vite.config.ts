import { fileURLToPath } from "node:url";
import { siteShell } from "@mark1russell7/site-pages/vite";
import { defineConfig } from "vite";

// The site has two pages: the home page (the playground, the laws and the API) and schema/, the schema check under a
// content security policy with no unsafe-eval. The deploy adds `status/` and `releases/`.
export default defineConfig({
  plugins: [siteShell({ themeKey: "optional-theme" })],
  build: {
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        schema: fileURLToPath(new URL("schema/index.html", import.meta.url)),
      },
    },
  },
});
