// The start of the page schema/: the examples, the live check of the two texts and the self-check. The policy of the page
// has no unsafe-eval, so a checker that makes code from a text fails here, and the site check of CI fails with it. The
// policy has no unsafe-inline too. The deploy adds an inline script and style to each page, and it adds their hashes to the policy.
import { byId, h, setupTheme, showBuild } from "@mark1russell7/site-pages/chrome";
import { outcomeOf, PRESETS, selfCheck, type Outcome } from "./schema-demo.ts";
import "@mark1russell7/site-pages/shell.css";
import "./style.css";
import "./schema-page.css";

setupTheme(byId<HTMLButtonElement>("theme"), "optional-theme");

const schemaText = byId<HTMLTextAreaElement>("schema-text");
const valueText = byId<HTMLTextAreaElement>("value-text");
const presets = byId("presets");

function summaryOf(outcome: Outcome): string {
  switch (outcome.kind) {
    case "json":
      return `The ${outcome.field} is not JSON: ${outcome.message}`;
    case "problems":
      return `The schema has ${String(outcome.problems.length)} problem(s), so it gives no checker.`;
    case "ok":
      return "ok: the schema accepts the value.";
    case "errors":
      return `err: ${String(outcome.errors.length)} bad field(s).`;
  }
}

function render(): void {
  const outcome = outcomeOf(schemaText.value, valueText.value);
  byId("schema-result").dataset["state"] = outcome.kind;
  byId("schema-summary").textContent = summaryOf(outcome);
  const rows =
    outcome.kind === "errors"
      ? outcome.errors.map((e) => h("li", {}, h("code", { class: "pointer" }, e.pointer === "" ? "(root)" : e.pointer), h("span", {}, ` ${e.keyword}: expected ${e.expected}, found ${e.found}`)))
      : outcome.kind === "problems"
        ? outcome.problems.map((p) => h("li", {}, h("code", { class: "pointer" }, p.pointer === "" ? "(root)" : p.pointer), h("span", {}, ` ${p.problem}`)))
        : [];
  byId("schema-errors").replaceChildren(...rows);
}

function choose(id: string): void {
  const preset = PRESETS.find((entry) => entry.id === id) ?? PRESETS[0];
  if (preset === undefined) return;
  schemaText.value = JSON.stringify(preset.schema, null, 2);
  valueText.value = JSON.stringify(preset.value, null, 2);
  for (const chip of presets.querySelectorAll<HTMLButtonElement>("button")) chip.setAttribute("aria-pressed", String(chip.dataset["preset"] === preset.id));
  render();
}

presets.replaceChildren(...PRESETS.map((preset) => h("button", { type: "button", class: "chip", "data-preset": preset.id, "aria-pressed": "false" }, preset.label)));
presets.addEventListener("click", (event) => {
  const chip = (event.target as Element).closest<HTMLButtonElement>("button[data-preset]");
  if (chip !== null) choose(chip.dataset["preset"] ?? "");
});
schemaText.addEventListener("input", render);
valueText.addEventListener("input", render);
choose(PRESETS[0]?.id ?? "");

const results = selfCheck();
const self = byId("self-list");
self.dataset["ok"] = String(results.every((r) => r.ok));
self.replaceChildren(...results.map((r) => h("li", { "data-ok": String(r.ok) }, h("strong", {}, r.ok ? "pass " : "FAIL "), h("span", {}, `${r.name}: ${r.found}`))));
const failures = results.filter((entry) => !entry.ok).map((r) => `the self-check of the schema page failed: ${r.name}: ${r.found}`);

const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "";
byId("policy").textContent = policy === "" ? "no policy" : policy;
if (!/script-src 'self'/.test(policy) || /unsafe-eval/.test(policy)) failures.push("the policy of the schema page lets a script make code from a text");
if (/unsafe-inline/.test(policy)) failures.push("the policy of the schema page lets each inline script and style operate");
showBuild(byId("build"), __BUILD__, "mark1russell7/optional");
// The site check of CI counts each uncaught exception as a problem of the page. The throw comes last, so the page shows each result first.
if (failures.length > 0) throw new Error(failures.join("; "));
