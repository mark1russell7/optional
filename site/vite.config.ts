import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { siteShell } from "@mark1russell7/site-pages/vite";
import { defineConfig, type Plugin } from "vite";

// The mark in the content security policy of a page. The plugin puts the hash of each inline script in its place.
const HASHES = "'inline-script-hashes'";

// This plugin gives each inline script of a page with the mark its hash in the policy, for example the theme script of
// the shell. The page then needs no 'unsafe-inline', and a policy with no 'unsafe-eval' stays strict.
function inlineScriptHashes(): Plugin {
  return {
    name: "optional-inline-script-hashes",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        if (!html.includes(HASHES)) return html;
        const hashes = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((match) => `'sha256-${createHash("sha256").update(match[1] ?? "").digest("base64")}'`);
        return html.replace(HASHES, hashes.join(" "));
      },
    },
  };
}

// The site has two pages: the home page (the playground, the laws and the API) and schema/, the schema check under a
// strict content security policy. The deploy adds `status/` and `releases/`.
export default defineConfig({
  plugins: [siteShell({ themeKey: "optional-theme" }), inlineScriptHashes()],
  build: {
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        schema: fileURLToPath(new URL("schema/index.html", import.meta.url)),
      },
    },
  },
});
