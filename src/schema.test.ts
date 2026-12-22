import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeFields, decodeText } from "./read.ts";
import {
  ANNOTATION_KEYWORDS,
  checkSchema,
  pointerText,
  schemaChecker,
  schemaDecoder,
  SUPPORTED_KEYWORDS,
  UNSUPPORTED_KEYWORDS,
  type SchemaChecker,
  type SchemaError,
  type SchemaProblem,
} from "./schema.ts";

function checkerOf<T = unknown>(schema: unknown, schemas?: Readonly<Record<string, unknown>>): SchemaChecker<T> {
  const result = schemaChecker<T>(schema, schemas === undefined ? {} : { schemas });
  if (result.tag === "err") throw new Error(`the schema has problems: ${JSON.stringify(result.error)}`);
  return result.value;
}

function errorsOf(schema: unknown, value: unknown): readonly SchemaError[] {
  const result = checkerOf(schema)(value);
  return result.tag === "err" ? result.error : [];
}

function problemsOf(schema: unknown, schemas?: Readonly<Record<string, unknown>>): readonly SchemaProblem[] {
  const result = schemaChecker(schema, schemas === undefined ? {} : { schemas });
  return result.tag === "err" ? result.error : [];
}

describe("schemaChecker", () => {
  it("gives the value when the schema accepts it", () => {
    const value = { id: "a", size: 2 };
    expect(checkerOf({ type: "object", required: ["id"] })(value)).toEqual({ tag: "ok", value });
  });

  it("gives one error for each bad field, with its path and its JSON Pointer", () => {
    const schema = {
      type: "object",
      properties: {
        id: { type: "string" },
        items: { type: "array", items: { type: "object", required: ["sent"], properties: { size: { minimum: 0 } } } },
      },
    };
    const errors = errorsOf(schema, { id: 4, items: [{ sent: 1, size: -1 }, {}] });
    expect(errors.map((e) => [e.pointer, e.keyword])).toEqual([
      ["/id", "type"],
      ["/items/0/size", "minimum"],
      ["/items/1/sent", "required"],
    ]);
    expect(errors[0]).toEqual({ path: ["id"], pointer: "/id", keyword: "type", schemaPointer: "/properties/id/type", expected: "string", found: "number" });
    expect(errors[2]).toMatchObject({ path: ["items", 1, "sent"], found: "undefined", schemaPointer: "/properties/items/items/required" });
  });

  it("gives the path of a missing field below the root in the order of the value", () => {
    const errors = errorsOf({ properties: { a: { properties: { b: { required: ["c"] } } } } }, { a: { b: {} } });
    expect(errors.map((e) => e.path)).toEqual([["a", "b", "c"]]);
    expect(errors.map((e) => e.pointer)).toEqual(["/a/b/c"]);
  });

  it("gives the error of dependentRequired at the path of the missing field", () => {
    const errors = errorsOf({ properties: { card: { dependentRequired: { number: ["expiry"] } } } }, { card: { number: "1" } });
    expect(errors).toMatchObject([{ path: ["card", "expiry"], keyword: "dependentRequired" }]);
  });

  it("escapes ~ and / in a JSON Pointer", () => {
    const errors = errorsOf({ additionalProperties: false }, { "a/b": 1, "c~d": 2 });
    expect(errors.map((e) => e.pointer)).toEqual(["/a~1b", "/c~0d"]);
    expect(errors[0]).toMatchObject({ keyword: "additionalProperties", expected: "no value", schemaPointer: "/additionalProperties" });
  });

  it("gives the schema pointer through a $ref", () => {
    const errors = errorsOf({ $defs: { name: { type: "string" } }, properties: { a: { $ref: "#/$defs/name" } } }, { a: 1 });
    expect(errors).toMatchObject([{ pointer: "/a", schemaPointer: "/properties/a/$ref/type" }]);
  });

  it("gives the text of the pattern of patternProperties in the schema pointer", () => {
    const errors = errorsOf({ patternProperties: { "^x/": { type: "number" } } }, { "x/1": "a" });
    expect(errors).toMatchObject([{ pointer: "/x~11", schemaPointer: "/patternProperties/^x~1/type" }]);
  });

  it("gives the errors of each schema of anyOf when no schema accepts the value", () => {
    const errors = errorsOf({ anyOf: [{ type: "string" }, { minimum: 10 }] }, 4);
    expect(errors.map((e) => e.keyword)).toEqual(["type", "minimum", "anyOf"]);
  });

  it("gives an error when two schemas of oneOf accept the value", () => {
    expect(errorsOf({ oneOf: [{ minimum: 1 }, { maximum: 9 }] }, 4).map((e) => e.keyword)).toEqual(["oneOf"]);
  });

  it("makes multipleOf exact on the decimal text of each number", () => {
    const check = checkerOf({ multipleOf: 0.1 });
    expect(check(0.3).tag).toBe("ok");
    expect(check(0.35).tag).toBe("err");
    expect(checkerOf({ multipleOf: 0.01 })(1e300).tag).toBe("ok");
  });

  it("counts the code points of a text", () => {
    expect(checkerOf({ maxLength: 1 })("\u{1F600}").tag).toBe("ok");
    expect(checkerOf({ minLength: 2 })("\u{1F600}").tag).toBe("err");
  });

  it("reads only the own fields of a record", () => {
    const value = JSON.parse('{"__proto__": 1}') as unknown;
    const schema = JSON.parse('{"properties": {"__proto__": {"type": "string"}}}') as unknown;
    expect(errorsOf(schema, value).map((e) => e.pointer)).toEqual(["/__proto__"]);
    expect(errorsOf(schema, {})).toEqual([]);
    expect(errorsOf({ required: ["constructor"] }, {}).map((e) => e.pointer)).toEqual(["/constructor"]);
  });

  it("refuses a value that JSON does not have with each type", () => {
    expect(errorsOf({ type: ["number", "null"] }, Number.NaN)).toMatchObject([{ keyword: "type", found: "number" }]);
    expect(errorsOf({ type: "object" }, undefined)).toMatchObject([{ found: "undefined" }]);
  });

  it("gives format no check, because format is an annotation", () => {
    expect(checkerOf({ format: "email" })("not an address").tag).toBe("ok");
  });

  it("finds the target of a $ref in the option schemas", () => {
    const check = checkerOf({ $id: "https://example.com/root", $ref: "item.json" }, { "https://example.com/item.json": { type: "integer" } });
    expect(check(1).tag).toBe("ok");
    expect(check(1.5).tag).toBe("err");
  });

  it("changes the target of $dynamicRef with the dynamic scope", () => {
    const tree = { $id: "https://example.com/tree", $dynamicAnchor: "node", type: "object", properties: { children: { type: "array", items: { $dynamicRef: "#node" } } } };
    const strict = { $id: "https://example.com/strict", $dynamicAnchor: "node", $ref: "tree", unevaluatedProperties: false };
    const check = checkerOf(strict, { "https://example.com/tree": tree });
    expect(check({ children: [{ children: [] }] }).tag).toBe("ok");
    const result = check({ children: [{ name: 1 }] });
    // The bad item makes `$ref` of the root fail. The field children is not also an error of the root.
    expect(result.tag === "err" ? result.error.map((e) => [e.pointer, e.keyword]) : []).toEqual([["/children/0/name", "unevaluatedProperties"]]);
  });

  it("keeps the result of unevaluatedProperties when a schema of anyOf fails", () => {
    const check = checkerOf({ anyOf: [{ properties: { a: true }, required: ["x"] }, true], unevaluatedProperties: false });
    expect(errorsOf({ anyOf: [{ properties: { a: true }, required: ["x"] }, true], unevaluatedProperties: false }, { a: 1 }).map((e) => e.pointer)).toEqual(["/a"]);
    expect(check({ a: 1, x: 2 }).tag).toBe("err");
    expect(check({ x: 2 }).tag).toBe("err");
    expect(check({}).tag).toBe("ok");
  });

  it("gives an error, not an endless check, for a loop that only the check finds", () => {
    // The static target of the $dynamicRef is the empty schema of $defs. In the check, the outer anchor is the root again.
    const inner = { $id: "https://example.com/inner", $defs: { end: { $dynamicAnchor: "next" } }, allOf: [{ $dynamicRef: "#next" }] };
    const outer = { $id: "https://example.com/outer", $dynamicAnchor: "next", $ref: "inner" };
    const errors = checkerOf(outer, { "https://example.com/inner": inner })(1);
    expect(errors.tag === "err" ? errors.error.map((e) => e.keyword) : []).toContain("$ref");
  });

  it("gives an error, not an endless check, for an object that holds itself", () => {
    const value: unknown[] = [];
    value.push(value);
    const result = checkerOf({ items: { $ref: "#" } })(value);
    expect(result.tag).toBe("err");
  });
});

describe("the problems of a schema", () => {
  it("gives each problem of a schema, and no checker", () => {
    const problems = problemsOf({ type: "text", minLength: -1, properties: { a: { required: "a" } }, $ref: "#/$defs/none" });
    expect(problems.map((p) => [p.pointer, p.keyword])).toEqual([
      ["/type", "type"],
      ["/minLength", "minLength"],
      ["/properties/a/required", "required"],
      ["/$ref", "$ref"],
    ]);
    expect(problems.every((p) => p.document === "" && p.problem !== "")).toBe(true);
  });

  it("refuses a dialect that is not draft 2020-12", () => {
    expect(problemsOf({ $schema: "http://json-schema.org/draft-07/schema#" })).toMatchObject([{ keyword: "$schema" }]);
    expect(problemsOf({ $schema: "https://json-schema.org/draft/2020-12/schema" })).toEqual([]);
  });

  it("refuses a value that is not a schema", () => {
    expect(problemsOf(4)).toMatchObject([{ pointer: "", keyword: "" }]);
    expect(problemsOf({ items: "a" })).toMatchObject([{ pointer: "/items" }]);
  });

  it("refuses a pattern that is not a regular expression", () => {
    expect(problemsOf({ pattern: "(" }).map((p) => p.keyword)).toEqual(["pattern"]);
    expect(problemsOf({ patternProperties: { "[": true } }).map((p) => p.keyword)).toEqual(["patternProperties"]);
  });

  it("refuses a schema that refers to itself on the same value", () => {
    expect(problemsOf({ $ref: "#" }).map((p) => p.keyword)).toEqual(["$ref"]);
    expect(problemsOf({ $defs: { a: { allOf: [{ $ref: "#/$defs/a" }] } } }).length).toBe(1);
  });

  it("refuses two schemas at one address, and an $id with a fragment", () => {
    expect(problemsOf({ $defs: { a: { $id: "x" }, b: { $id: "x" } } }).map((p) => p.keyword)).toEqual(["$id"]);
    expect(problemsOf({ $id: "https://example.com/a#b" }).map((p) => p.keyword)).toEqual(["$id"]);
  });

  it("gives the address of the document of a problem of the option schemas", () => {
    expect(problemsOf({ $ref: "https://example.com/a" }, { "https://example.com/a": { type: 1 } })).toMatchObject([{ document: "https://example.com/a", pointer: "/type" }]);
  });
});

describe("schemaDecoder", () => {
  it("makes a decoder of the entry /read from a checker", () => {
    const decode = decodeFields({ name: decodeText, size: schemaDecoder(checkerOf<number>({ type: "integer", minimum: 0 })) });
    expect(decode({ name: "a", size: 2 })).toEqual({ tag: "ok", value: { name: "a", size: 2 } });
    expect(decode({ name: "a", size: -1 })).toEqual({ tag: "err", error: { path: ["size"], expected: "a number of 0 or more", found: "number" } });
  });
});

describe("checkSchema", () => {
  const schema = { type: "object", required: ["id"], properties: { size: { minimum: 0 } } };

  it("gives the same value when the schema accepts it", () => {
    const value = { id: "a", size: 2 };
    const result = checkSchema(schema, value);
    expect(result).toEqual({ tag: "ok", value });
    expect(result.tag === "ok" && result.value).toBe(value);
  });

  it("gives each error of a value that the schema refuses", () => {
    const value = { size: -1 };
    const errors = errorsOf(schema, value);
    expect(errors).toHaveLength(2);
    expect(checkSchema(schema, value)).toEqual({ tag: "err", error: { tag: "value", errors } });
  });

  it("gives each problem of a bad schema, and does not read the value", () => {
    const bad = { type: "text", minimum: "0" };
    const value = new Proxy({}, { ownKeys: () => { throw new Error("the function read the value"); } });
    expect(checkSchema(bad, value)).toEqual({ tag: "err", error: { tag: "schema", problems: problemsOf(bad) } });
    expect(problemsOf(bad)).toHaveLength(2);
  });

  it("reads the documents of the option schemas", () => {
    const schemas = { "https://example.com/id": { type: "string" } };
    const refers = { $ref: "https://example.com/id" };
    expect(checkSchema(refers, "a", { schemas })).toEqual({ tag: "ok", value: "a" });
    expect(checkSchema(refers, 1, { schemas })).toMatchObject({ error: { tag: "value", errors: [{ keyword: "type", pointer: "" }] } });
    expect(checkSchema(refers, "a")).toMatchObject({ error: { tag: "schema", problems: [{ keyword: "$ref" }] } });
  });

  it("gives a result that JSON holds", () => {
    for (const result of [checkSchema(schema, { id: 1 }), checkSchema(schema, {}), checkSchema({ type: 1 }, {})]) {
      expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    }
  });
});

describe("pointerText", () => {
  it("gives the JSON Pointer of a path", () => {
    expect(pointerText([])).toBe("");
    expect(pointerText(["a", 0, "b/c", "~"])).toBe("/a/0/b~1c/~0");
  });
});

describe("the keyword lists", () => {
  it("name each keyword one time", () => {
    const all = [...SUPPORTED_KEYWORDS, ...ANNOTATION_KEYWORDS, ...Object.keys(UNSUPPORTED_KEYWORDS)];
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(UNSUPPORTED_KEYWORDS)).toEqual(["$vocabulary"]);
  });
});

describe("the content security policy", () => {
  // The site page schema/ runs the checker under a policy with no unsafe-eval in the browser check of CI. This test reads the built file.
  it("has no code made from a text at run time in the built entry", () => {
    const built = readFileSync(new URL("../dist/schema.js", import.meta.url), "utf8");
    expect(built).not.toMatch(/\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/);
  });
});
