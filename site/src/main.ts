// The start of the page: the theme, the playground, the laws, the live decoder, the API tables and the build line.
import { result, type ApiRow } from "./api.ts";
import { byId, copyText, h, setupTheme, showBuild } from "@mark1russell7/site-pages/chrome";
import { DECODER_CODE, DECODER_SAMPLE, readFeed } from "./decoder-demo.ts";
import { ENTRIES } from "./entries.ts";
import { LawPanel } from "./law-panel.ts";
import { Playground } from "./playground.ts";
import "@mark1russell7/site-pages/shell.css";
import "./style.css";

setupTheme(byId<HTMLButtonElement>("theme"), "optional-theme");
new Playground();
new LawPanel();

const rowOf = (row: ApiRow): HTMLElement =>
  h(
    "tr",
    {},
    h("td", {}, ...row.names.map((name) => h("code", { class: "name" }, name))),
    h("td", {}, row.what),
    h(
      "td",
      { class: "live" },
      ...row.examples.map((example) => h("div", { class: "ex" }, h("code", {}, example.code), h("span", { class: "arrow", "aria-hidden": "true" }, "→"), h("output", {}, result(example)))),
    ),
  );

// One table for each entry of the package. The table of the root entry is open, and a person opens each other table.
byId("api-tables").replaceChildren(
  ...ENTRIES.map(({ path, specifier, title, rows }) =>
    h(
      "details",
      { class: "card table-card entry", "data-entry": path, ...(path === "." ? { open: "" } : {}) },
      h("summary", {}, h("code", {}, specifier), h("span", { class: "hint" }, ` ${title}`)),
      h(
        "div",
        { class: "table-scroll" },
        h(
          "table",
          {},
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Export"), h("th", { scope: "col" }, "What it does"), h("th", { scope: "col" }, "Live example"))),
          h("tbody", {}, ...rows.map(rowOf)),
        ),
      ),
    ),
  ),
);

const feedText = byId<HTMLTextAreaElement>("feed-text");
function showFeed(): void {
  const read = readFeed(feedText.value);
  byId("feed-result").dataset["state"] = read.tag;
  byId("feed-lines").replaceChildren(...(read.tag === "ok" ? [read.value] : read.error).map((line) => h("li", {}, h("code", {}, line))));
}
byId("feed-code").textContent = DECODER_CODE;
feedText.value = DECODER_SAMPLE;
feedText.addEventListener("input", showFeed);
showFeed();

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  button.addEventListener("click", () => void copyText(button, byId(button.dataset["copy"]!).textContent ?? ""));
}

showBuild(byId("build"), __BUILD__, "mark1russell7/optional");
