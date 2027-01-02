/**
 * The probe of the playground and of the law panel. The site check of the Pages workflow starts it in a browser at each
 * width, before the deploy. A failed check stops the deploy.
 *
 * The site check reads this TypeScript file directly. It removes the types and the `export` line, and it starts the
 * result as the body of an async function.
 */

// The site check gives these helpers to the probe. Each element of this page is an HTML element.
declare const check: (name: string, ok: unknown, detail?: unknown) => boolean;
declare const until: <T>(fn: () => T | Promise<T>, ms?: number) => Promise<T>;
declare const $: (selector: string) => HTMLElement | null;
declare const $$: (selector: string) => HTMLElement[];
declare const type: (target: string | Element, text: string) => void;
declare const click: (target: string | Element) => void;

const result = () => $("#result-value")?.textContent ?? "";
const states = (): (string | undefined)[] => $$("#track .station[data-index]").map((li) => li.dataset["state"]);

check("the first example gives 8", await until(() => result() === "8"), result());
check("the track shows some at each step of the first example", states().join() === "some,some,some,value", states().join());

click('#quick [data-input="null"]');
check("the input null gives none after fromNullable", await until(() => states()[0] === "none"), states().join());
check("after none, the steps are skipped", states().slice(1, -1).every((s) => s === "skipped"), states().join());
check("the input null gives the default 0", result() === "0", result());

type("#value", "25");
check("the typed value 25 gives 10", await until(() => result() === "10"), result());

click('#quick [data-input="throw"]');
check("a read that throws stops the pipeline", await until(() => $("#result")?.dataset["state"] === "error"), result());
click('#starts [data-id="try"]');
check("the start try changes the exception into none", await until(() => states()[0] === "none" && result() === "0"), `${states().join()} ${result()}`);

// The arrow keys move the choice and the focus. The choice goes around at each end.
const press = (target: string, key: string) => $(target)?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const starts = $$("#starts [data-id]").map((button) => button.dataset["id"]);
const start = () => $('#starts [aria-checked="true"]')?.dataset["id"];
click(`#starts [data-id="${starts[0]}"]`);
press("#starts", "ArrowLeft");
check("the left arrow goes from the first start to the last", start() === starts.at(-1) && (document.activeElement as HTMLElement | null)?.dataset["id"] === start(), start());
press("#starts", "ArrowRight");
check("the right arrow goes back to the first start", start() === starts[0] && $$('#starts [tabindex="0"]').length === 1, start());
click('#starts [data-id="try"]');

const before = states().length;
click('#palette [data-add="inc"]');
check("a new step adds a station", await until(() => states().length === before + 1), `${before} -> ${states().length}`);

click('#presets [data-preset="why"]');
check("some(null) is present, so map gives some(0)", await until(() => result() === "some(0)"), result());

const entries = () => $$("#api-tables .entry").map((entry) => `${entry.dataset["entry"]} ${entry.querySelectorAll("tbody tr").length > 0}`);
check("the page has one table for each entry of the package", entries().join() === ". true,./read true,./schema true,./structure true", entries().join());

const feed = () => $$("#feed-lines li").map((line) => line.textContent).join("; ");
check("the decoder names each bad field of the first text", feed() === "$.title: expected text, found undefined; $.items[1].sent: expected time, found string", feed());
type("#feed-text", '{ "title": "Floods", "items": [] }');
check("the decoder gives the value of a good text", await until(() => $("#feed-result")?.dataset["state"] === "ok"), feed());

const laws = () => $$("#law-list .law");
check("the panel shows the seven laws", await until(() => laws().length === 7), `${laws().length} laws`);
check(
  "each law passes on each case",
  laws().every((law) => law.dataset["ok"] === "true" && /200 \/ 200/.test(law.querySelector(".count")?.textContent ?? "")),
  laws().map((law) => `${law.dataset["law"]}: ${law.querySelector(".count")?.textContent}`).join(", "),
);

click("#broken");
const failing = () => laws().filter((law) => law.dataset["ok"] === "false").map((law) => law.dataset["law"]);
check("the broken implementation fails the identity laws on o", await until(() => failing().join() === "functor-identity,right-identity"), failing().join());
click("#broken");
check("the package passes again", await until(() => failing().length === 0), failing().join());

const rows = () => $$('#api-tables [data-entry="."] tbody tr');
check("each row of the root entry shows a live result", rows().length > 0 && rows().every((row) => row.querySelector("output") !== null), `${rows().length} rows`);
const outputs = () => $$("#api-tables output");
check("no live result is empty", outputs().length > 0 && outputs().every((o) => (o.textContent ?? "") !== ""), `${outputs().length} results`);

export {};
