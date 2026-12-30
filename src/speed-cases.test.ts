import { canonicalJson, sha256Hex } from "@mark1russell7/rigor-generators";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CASES, valuesOf } from "../bench/speed-cases.ts";
import { decodeFields, decodeText, isRecord } from "./read.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// This test reads no time. The speed gate reads the times in CI (`bench/speed-gate.ts`).
describe("the cases of the speed gate", () => {
  it.each(Object.keys(CASES))("%s: gives one result for the same input", async (id) => {
    const [first, second] = [await CASES[id]?.(ROOT), await CASES[id]?.(ROOT)];
    expect(first?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(second?.hash).toBe(first?.hash);
    // A second call in the same process gives the same result too.
    expect(sha256Hex(canonicalJson(first?.run()))).toBe(first?.hash);
  });

  it("have records to read, and values that are not records", () => {
    const values = valuesOf(100);
    expect(values.filter(isRecord)).toHaveLength(75);
    expect(values.filter((value) => decodeFields({ id: decodeText })(value).tag === "ok")).toHaveLength(75);
  });

  it("have fields that the schema refuses, and fields that it accepts", async () => {
    const results = (await CASES["check 750 records against a JSON Schema"]?.(ROOT))?.run() as readonly { readonly tag: string }[];
    expect(results).toHaveLength(750);
    expect(new Set(results.map((result) => result.tag))).toEqual(new Set(["ok", "err"]));
  });

  it("have a list of records with no two equal records, so the check reads the full list", async () => {
    expect((await CASES["check that 1500 records are all different"]?.(ROOT))?.run()).toBe("ok");
  });
});
