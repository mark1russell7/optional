import { describe, expect, it } from "vitest";
import { outcomeOf, PRESETS, selfCheck } from "./schema-demo.ts";

describe("the page schema/", () => {
  it("passes each case of its self-check", () => {
    const results = selfCheck();
    expect(results.length).toBe(PRESETS.length);
    expect(results.filter((r) => !r.ok)).toEqual([]);
  });

  it("names the text that is not JSON", () => {
    expect(outcomeOf("{", "1")).toMatchObject({ kind: "json", field: "schema" });
    expect(outcomeOf("true", "[")).toMatchObject({ kind: "json", field: "value" });
  });

  it("gives the problems of a schema", () => {
    expect(outcomeOf('{"type": "text"}', "1")).toMatchObject({ kind: "problems", problems: [{ pointer: "/type" }] });
  });

  it("gives ok for a value that the schema accepts", () => {
    expect(outcomeOf('{"type": "integer"}', "4")).toEqual({ kind: "ok" });
  });
});
