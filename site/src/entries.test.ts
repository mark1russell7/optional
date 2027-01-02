import { expect, describe, it } from "vitest";
import packageJson from "../../package.json" with { type: "json" };
import { result } from "./api.ts";
import { DECODER_SAMPLE, readFeed } from "./decoder-demo.ts";
import { ENTRIES } from "./entries.ts";

const MODULES = import.meta.glob<Record<string, unknown>>("../../dist/*.js");

describe("the API tables", () => {
  it("have one table for each entry of the package", () => {
    expect(ENTRIES.map((entry) => entry.path)).toEqual(Object.keys(packageJson.exports).filter((path) => path !== "./package.json"));
  });

  it.each(ENTRIES)("name each export of $specifier, and no other name", async ({ path, rows }) => {
    const target = (packageJson.exports as unknown as Readonly<Record<string, { readonly default: string }>>)[path]?.default ?? "";
    const load = MODULES[`../../${target.slice(2)}`];
    if (load === undefined) throw new Error(`no built file ${target}`);
    const exports = Object.keys(await load()).sort();
    // A type has no value at run time, so the table of the root entry has more names.
    const named = rows.flatMap((row) => row.names.filter((name) => !name.includes("<") && name !== "None").map((name) => name.replace(/\(.*$/, ""))).sort();
    expect(named).toEqual(exports);
  });

  it("give a result for each example", () => {
    const all = Object.fromEntries(ENTRIES.flatMap((entry) => entry.rows.flatMap((row) => row.examples.map((example) => [example.code, result(example)]))));
    expect(all['readText(" Flood ")']).toBe("Flood");
    expect(all["decodeNumber(NaN)"]).toBe('{"tag":"err","error":{"path":[],"expected":"a finite number","found":"number"}}');
    expect(all["checkFields({ id: decodeText, count: decodeNumber })({}) // the paths"]).toBe("$.id, $.count");
    expect(all['httpTimeReader({ now: Date.UTC(2027, 0) })("Monday, 01-Mar-77 00:00:00 GMT")']).toBe(String(Date.UTC(1977, 2)));
    expect(all['schemaChecker({ requird: ["a"] }, { unknown: "refuse" }).tag']).toBe("err");
    expect(all["cachedSchemaChecker(schema) === cachedSchemaChecker(schema)"]).toBe("true");
    expect(all["schemaDecoder(checker)(1) // anyOf: string, null"]).toContain("string or null");
    expect(all["optionalsOf(WHOLE_NUMBERS).contains(some(1.5))"]).toBe("false");
    expect(all['OPTIONAL_NUMBER_JSON.decode.apply({ tag: "none", more: 1 }).tag']).toBe("err");
  });
});

describe("the live decoder", () => {
  it("gives one line for each bad field of the first text", () => {
    expect(readFeed(DECODER_SAMPLE)).toEqual({ tag: "err", error: ["$.title: expected text, found undefined", "$.items[1].sent: expected time, found string"] });
  });

  it("gives the value of a good text, and a reason for a text that is not JSON", () => {
    expect(readFeed('{"title":"Floods","items":[{"id":"a","sent":"2026-11-18T10:00:00Z"}]}')).toEqual({ tag: "ok", value: "Floods: 1 item(s), the last one at 2026-11-18T10:00:00.000Z" });
    expect(readFeed("{")).toMatchObject({ tag: "err", error: [expect.stringMatching(/^not JSON: /)] });
  });
});
