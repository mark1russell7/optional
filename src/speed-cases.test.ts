import { canonicalJson, sha256Hex } from "@mark1russell7/rigor-generators";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GROWTH_CASES, planted } from "../bench/growth-cases.ts";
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

  it("have a long enum and a list with keys that pass, and an anyOf and a list of results that fail", async () => {
    const run = async (id: string): Promise<unknown> => (await CASES[id]?.(ROOT))?.run();
    expect(await run("check 2000 texts against an enum of 2000 names")).toBe("ok");
    expect(await run("decode a list of 1500 records with one key for each")).toBe("ok");
    expect(await run("collect 20000 results with 10000 errors")).toBe("invalid");
    expect(await run("check 1500 records against an anyOf that refuses each")).toEqual(Array.from({ length: 1500 }, () => "err"));
  });
});

// The growth check reads the times in CI (`bench/growth-gate.ts`). These tests show that each case reads its full input.
describe("the cases of the growth check", () => {
  const tags: Readonly<Record<string, string>> = {
    "check that the records of a list are all different": "ok",
    "find the two equal records at the end of a list": "err",
    "check a list of texts against a long enum": "ok",
    "check a list against an anyOf that fails for each item": "err",
    "decode a list with one key for each item": "ok",
    "collect the errors of a list of results": "invalid",
    "decode a JSON value with many records": "ok",
  };

  it("have a known result for each size", () => {
    for (const size of [10, 100]) {
      expect(Object.fromEntries(Object.entries(GROWTH_CASES).map(([id, caseOf]) => [id, (caseOf(size)() as { readonly tag: string }).tag]))).toEqual(tags);
    }
  });

  it("have a planted case that finds each item one time", () => {
    expect(planted(40)()).toBe(40);
  });
});
