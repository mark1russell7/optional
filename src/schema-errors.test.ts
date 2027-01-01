// The full text, place and keyword of each error and of each problem. The official suite proves only which values are
// valid, so these tables hold the rest: one row for each keyword, and one row for each kind of problem.
import { describe, expect, it } from "vitest";
import { err, type Result } from "./index.ts";
import { ANNOTATION_KEYWORDS, schemaChecker, schemaDecoder, SUPPORTED_KEYWORDS, type SchemaError, type SchemaOptions, type SchemaProblem } from "./schema.ts";

type Outcome = { readonly problems: readonly SchemaProblem[] } | { readonly errors: readonly SchemaError[] };

function outcomeOf(schema: unknown, value: unknown, options: SchemaOptions = {}): Outcome {
  const checker = schemaChecker(schema, options);
  if (checker.tag === "err") return { problems: checker.error };
  const result = checker.value(value);
  return { errors: result.tag === "err" ? result.error : [] };
}

// An error in the order of a sentence: at this path, this keyword at this place of the schema expected this, and found that.
function bad(path: readonly (string | number)[], keyword: string, schemaPointer: string, expected: string, found: SchemaError["found"]): SchemaError {
  return { path, pointer: path.map((part) => `/${part}`).join(""), keyword, schemaPointer, expected, found };
}

const LONG = "a".repeat(61);

// Each keyword that can refuse a value: a schema, a bad value and each error of it.
const REFUSALS: readonly (readonly [keyword: string, schema: unknown, value: unknown, errors: readonly SchemaError[]])[] = [
  ["type", { type: "string" }, 1, [bad([], "type", "/type", "string", "number")]],
  ["type", { type: ["string", "null"] }, 1, [bad([], "type", "/type", "string or null", "number")]],
  ["type", { type: ["string", "string"] }, 1, [bad([], "type", "/type", "string", "number")]],
  ["type", { type: "integer" }, 1.5, [bad([], "type", "/type", "integer", "number")]],
  ["enum", { enum: ["a", 1, null] }, "b", [bad([], "enum", "/enum", 'one of "a",1,null', "string")]],
  ["enum", { enum: [LONG] }, "b", [bad([], "enum", "/enum", "the one value of the schema", "string")]],
  ["enum", { enum: [] }, "b", [bad([], "enum", "/enum", "no value", "string")]],
  ["enum", { enum: [LONG, 1] }, "b", [bad([], "enum", "/enum", "one of the 2 values of the schema", "string")]],
  ["const", { const: { a: 1 } }, "b", [bad([], "const", "/const", '{"a":1}', "string")]],
  ["const", { const: LONG }, "b", [bad([], "const", "/const", "the constant of the schema", "string")]],
  ["minLength", { minLength: 2 }, "a", [bad([], "minLength", "/minLength", "a text of 2 characters or more", "string")]],
  ["maxLength", { maxLength: 2 }, "abc", [bad([], "maxLength", "/maxLength", "a text of 2 characters or fewer", "string")]],
  ["pattern", { pattern: "^a+$" }, "b", [bad([], "pattern", "/pattern", "a text that matches ^a+$", "string")]],
  ["pattern", { pattern: LONG }, "b", [bad([], "pattern", "/pattern", "a text that matches the pattern of the schema", "string")]],
  ["minimum", { minimum: 2 }, 1, [bad([], "minimum", "/minimum", "a number of 2 or more", "number")]],
  ["maximum", { maximum: 2 }, 3, [bad([], "maximum", "/maximum", "a number of 2 or less", "number")]],
  ["exclusiveMinimum", { exclusiveMinimum: 2 }, 2, [bad([], "exclusiveMinimum", "/exclusiveMinimum", "a number more than 2", "number")]],
  ["exclusiveMaximum", { exclusiveMaximum: 2 }, 2, [bad([], "exclusiveMaximum", "/exclusiveMaximum", "a number less than 2", "number")]],
  ["multipleOf", { multipleOf: 0.1 }, 0.25, [bad([], "multipleOf", "/multipleOf", "a multiple of 0.1", "number")]],
  ["minItems", { minItems: 2 }, [1], [bad([], "minItems", "/minItems", "2 items or more", "array")]],
  ["maxItems", { maxItems: 1 }, [1, 2], [bad([], "maxItems", "/maxItems", "1 item or fewer", "array")]],
  ["uniqueItems", { uniqueItems: true }, [1, 1], [bad([], "uniqueItems", "/uniqueItems", "items that are all different", "array")]],
  ["contains", { contains: { type: "string" } }, [1], [bad([], "contains", "/contains", "1 item or more that the schema of contains accepts", "array")]],
  ["minContains", { contains: { type: "string" }, minContains: 2 }, ["a"], [bad([], "minContains", "/minContains", "2 items or more that the schema of contains accepts", "array")]],
  ["maxContains", { contains: { type: "string" }, maxContains: 1 }, ["a", "b"], [bad([], "maxContains", "/maxContains", "1 item or fewer that the schema of contains accepts", "array")]],
  ["minProperties", { minProperties: 2 }, { a: 1 }, [bad([], "minProperties", "/minProperties", "2 fields or more", "object")]],
  ["maxProperties", { maxProperties: 1 }, { a: 1, b: 2 }, [bad([], "maxProperties", "/maxProperties", "1 field or fewer", "object")]],
  ["required", { required: ["a", "b"] }, { b: 1 }, [bad(["a"], "required", "/required", "a value", "undefined")]],
  ["dependentRequired", { dependentRequired: { a: ["b"] } }, { a: 1 }, [bad(["b"], "dependentRequired", "/dependentRequired", "a value, because the field a is present", "undefined")]],
  ["not", { not: { type: "string" } }, "a", [bad([], "not", "/not", "a value that the schema of not refuses", "string")]],
  // A keyword that holds a schema gives the error of that schema, with its place in the schema.
  ["$ref", { $ref: "#/$defs/a", $defs: { a: { type: "string" } } }, 1, [bad([], "type", "/$ref/type", "string", "number")]],
  ["$dynamicRef", { $dynamicRef: "#a", $defs: { a: { $dynamicAnchor: "a", type: "string" } } }, 1, [bad([], "type", "/$dynamicRef/type", "string", "number")]],
  ["allOf", { allOf: [true, { type: "string" }, { minimum: 2 }] }, 1, [bad([], "type", "/allOf/1/type", "string", "number"), bad([], "minimum", "/allOf/2/minimum", "a number of 2 or more", "number")]],
  [
    "anyOf",
    { anyOf: [{ type: "string" }, { minimum: 2 }] },
    1,
    [
      bad([], "type", "/anyOf/0/type", "string", "number"),
      bad([], "minimum", "/anyOf/1/minimum", "a number of 2 or more", "number"),
      bad([], "anyOf", "/anyOf", "a value that a schema of anyOf accepts", "number"),
    ],
  ],
  [
    "oneOf",
    { oneOf: [{ type: "string" }, { minimum: 2 }] },
    1,
    [
      bad([], "type", "/oneOf/0/type", "string", "number"),
      bad([], "minimum", "/oneOf/1/minimum", "a number of 2 or more", "number"),
      bad([], "oneOf", "/oneOf", "a value that one schema of oneOf accepts", "number"),
    ],
  ],
  // The errors of the schemas do not show when two schemas accept the value.
  ["oneOf", { oneOf: [{ type: "string" }, true, { minimum: 1 }] }, 1, [bad([], "oneOf", "/oneOf", "a value that only one schema of oneOf accepts", "number")]],
  ["then", { if: { minimum: 1 }, then: { type: "string" }, else: false }, 1, [bad([], "type", "/then/type", "string", "number")]],
  ["else", { if: { minimum: 1 }, then: false, else: { type: "string" } }, 0, [bad([], "type", "/else/type", "string", "number")]],
  ["dependentSchemas", { dependentSchemas: { a: { required: ["b"] } } }, { a: 1 }, [bad(["b"], "required", "/dependentSchemas/a/required", "a value", "undefined")]],
  ["prefixItems", { prefixItems: [true, { type: "string" }] }, [1, 2], [bad([1], "type", "/prefixItems/1/type", "string", "number")]],
  ["items", { items: { type: "string" } }, ["a", 1], [bad([1], "type", "/items/type", "string", "number")]],
  ["properties", { properties: { a: { type: "string" } } }, { a: 1 }, [bad(["a"], "type", "/properties/a/type", "string", "number")]],
  ["patternProperties", { patternProperties: { "^a": { type: "string" } } }, { ab: 1 }, [bad(["ab"], "type", "/patternProperties/^a/type", "string", "number")]],
  ["additionalProperties", { properties: { a: true }, additionalProperties: { type: "string" } }, { a: 1, b: 1 }, [bad(["b"], "type", "/additionalProperties/type", "string", "number")]],
  ["propertyNames", { propertyNames: { maxLength: 1 } }, { ab: 1 }, [bad(["ab"], "maxLength", "/propertyNames/maxLength", "a field name: a text of 1 character or fewer", "string")]],
  ["unevaluatedItems", { prefixItems: [true], unevaluatedItems: { type: "string" } }, [1, 2], [bad([1], "type", "/unevaluatedItems/type", "string", "number")]],
  ["unevaluatedProperties", { properties: { a: true }, unevaluatedProperties: { type: "string" } }, { a: 1, b: 1 }, [bad(["b"], "type", "/unevaluatedProperties/type", "string", "number")]],
  // The schema `false` has no keyword of its own. Its error has the keyword and the place that hold it.
  ["properties", { properties: { a: false } }, { a: 1 }, [bad(["a"], "properties", "/properties/a", "no value", "number")]],
  ["false", false, 1, [bad([], "false", "", "no value", "number")]],
  // A loop that only the check finds: the dynamic reference goes back to the outer schema on the same value.
  [
    "$ref",
    { $id: "https://example.com/a", $dynamicAnchor: "n", $ref: "b", $defs: { b: { $id: "b", $dynamicRef: "#n", $defs: { n: { $dynamicAnchor: "n" } } } } },
    1,
    [bad([], "$ref", "/$ref/$dynamicRef/$ref", "a check that ends, but the schema and the value make a loop", "number")],
  ],
];

// The keywords that hold a name, an address or a place. They refuse no value: the table of the problems reads them.
const NO_REFUSAL = ["$schema", "$id", "$anchor", "$dynamicAnchor", "$defs", "if"];

describe("the errors of a value", () => {
  it.each(REFUSALS)("%s gives its full error for the schema %j and the value %j", (_, schema, value, errors) => {
    expect(outcomeOf(schema, value)).toEqual({ errors });
  });

  it("has a row for each keyword of the checker", () => {
    const rows = new Set(REFUSALS.map(([keyword]) => keyword).filter((keyword) => keyword !== "false"));
    expect([...rows, ...NO_REFUSAL].sort()).toEqual([...SUPPORTED_KEYWORDS].sort());
  });

  it("schemaDecoder gives the first error of the list", () => {
    const checker = schemaChecker({ properties: { a: { type: "string" }, b: { minimum: 2 } } });
    if (checker.tag === "err") throw new Error("the schema has problems");
    expect(schemaDecoder(checker.value)({ a: 1, b: 1 })).toEqual({ tag: "err", error: { path: ["a"], expected: "string", found: "number" } });
    // A checker that a program wrote has no mode `first`, so the decoder reads its list.
    const own = schemaDecoder(() => ({ tag: "err", error: [bad(["x"], "k", "/k", "one", "null"), bad(["y"], "k", "/k", "two", "null")] }));
    expect(own(null)).toEqual({ tag: "err", error: { path: ["x"], expected: "one", found: "null" } });
    // The list of such a checker has the type of an array, which can be empty.
    const empty: (value: unknown) => Result<string, readonly SchemaError[]> = () => err([]);
    expect(schemaDecoder(empty)(null)).toEqual({ tag: "err", error: { path: [], expected: "a value that the checker accepts", found: "null" } });
  });

  it("compares the length of two lists, and the fields of two records", () => {
    const errors = (constant: unknown, value: unknown): number => {
      const outcome = outcomeOf({ const: constant }, value);
      return "errors" in outcome ? outcome.errors.length : -1;
    };
    expect(errors([1], [1, 2])).toBe(1);
    expect(errors([1, 2], [1])).toBe(1);
    expect(errors({ a: 1 }, { a: 1, b: 2 })).toBe(1);
    expect(errors({ a: 1, b: 2 }, { a: 1 })).toBe(1);
    expect(errors({ a: undefined }, { b: undefined })).toBe(1);
    expect(errors([], {})).toBe(1);
    expect(errors({}, [])).toBe(1);
    expect(errors({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(0);
  });
});

const problem = (pointer: string, keyword: string, text: string, document = ""): SchemaProblem => ({ document, pointer, keyword, problem: text });

const COUNT = "the value is an integer of 0 or more";
const NUMBER = "the value is a number";
const TYPE = "a type is one of null, boolean, object, array, number, string and integer, or an array of them";
const ANCHOR = "an anchor is a name: a letter or _, then letters, digits, -, _ and .";
const ONE_OR_MORE = "the value is an array of one schema or more";
const RECORD = "the value is a record of schemas";
const LOOP = "the schema refers to itself with no step into the value, so a check never ends";
const NOT_SCHEMA = "a schema is a record or a boolean, not string";

// Each kind of problem: the keyword, a schema and each problem of it.
type ProblemRow = readonly [keyword: string, schema: unknown, problems: readonly SchemaProblem[], options?: SchemaOptions];
const PROBLEMS: readonly ProblemRow[] = [
  ["", "a", [problem("", "", NOT_SCHEMA)]],
  ["$schema", { $schema: "https://example.com/a" }, [problem("/$schema", "$schema", "the dialect of the checker is https://json-schema.org/draft/2020-12/schema")]],
  ["$schema", { $schema: 1 }, [problem("/$schema", "$schema", "the dialect of the checker is https://json-schema.org/draft/2020-12/schema")]],
  ["$schema", { $schema: "https://json-schema.org/draft/2020-12/schema#a" }, [problem("/$schema", "$schema", "the dialect of the checker is https://json-schema.org/draft/2020-12/schema")]],
  ["$id", { $id: 1 }, [problem("/$id", "$id", "an $id is a text with no fragment")]],
  ["$id", { $id: "a#b" }, [problem("/$id", "$id", "an $id is a text with no fragment")]],
  ["$id", { $defs: { a: { $id: "x" }, b: { $id: "x" } } }, [problem("/$defs/b/$id", "$id", "two schemas have the address x")]],
  ["$anchor", { $anchor: "1a" }, [problem("/$anchor", "$anchor", ANCHOR)]],
  ["$anchor", { $defs: { a: { $anchor: "x" }, b: { $anchor: "x" } } }, [problem("/$defs/b/$anchor", "$anchor", "two schemas have the anchor #x")]],
  ["$dynamicAnchor", { $dynamicAnchor: 1 }, [problem("/$dynamicAnchor", "$dynamicAnchor", ANCHOR)]],
  ["$dynamicAnchor", { $defs: { a: { $anchor: "x" }, b: { $dynamicAnchor: "x" } } }, [problem("/$defs/b/$dynamicAnchor", "$dynamicAnchor", "two schemas have the anchor #x")]],
  ["$ref", { $ref: 1 }, [problem("/$ref", "$ref", "a reference is a text")]],
  ["$ref", { properties: { a: { $ref: "#/$defs/b" } } }, [problem("/properties/a/$ref", "$ref", "no schema is at #/$defs/b")]],
  // A JSON Pointer reads only the own fields of a record and the items of a list.
  ["$ref", { $ref: "#/constructor/prototype" }, [problem("/$ref", "$ref", "no schema is at #/constructor/prototype")]],
  ["$ref", { $ref: "#/__proto__" }, [problem("/$ref", "$ref", "no schema is at #/__proto__")]],
  ["$ref", { $ref: "#/allOf/01", allOf: [true, true] }, [problem("/$ref", "$ref", "no schema is at #/allOf/01")]],
  // The problem of a loop has the place of the keyword that closes the loop.
  ["$ref", { $defs: { a: { allOf: [{ $ref: "#/$defs/a" }] } } }, [problem("/$defs/a/allOf/0/$ref", "$ref", LOOP)]],
  ["$dynamicRef", { $dynamicRef: 1 }, [problem("/$dynamicRef", "$dynamicRef", "a reference is a text")]],
  ["$dynamicRef", { $dynamicRef: "#a" }, [problem("/$dynamicRef", "$dynamicRef", "no schema is at #a")]],
  ["type", { type: "text" }, [problem("/type", "type", TYPE)]],
  ["type", { type: [] }, [problem("/type", "type", TYPE)]],
  ["type", { type: ["string", 1] }, [problem("/type", "type", TYPE)]],
  ["enum", { enum: "a" }, [problem("/enum", "enum", "an enum is an array")]],
  ...["minLength", "maxLength", "minItems", "maxItems", "minContains", "maxContains", "minProperties", "maxProperties"].flatMap((keyword) =>
    [-1, 1.5, "1"].map((value) => [keyword, { [keyword]: value }, [problem(`/${keyword}`, keyword, COUNT)]] as const),
  ),
  ...["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"].flatMap((keyword) => [NaN, "1"].map((value) => [keyword, { [keyword]: value }, [problem(`/${keyword}`, keyword, NUMBER)]] as const)),
  ["multipleOf", { multipleOf: 0 }, [problem("/multipleOf", "multipleOf", "the value is a number more than 0")]],
  ["pattern", { pattern: "(" }, [problem("/pattern", "pattern", "a pattern is the text of a regular expression")]],
  ["pattern", { pattern: 1 }, [problem("/pattern", "pattern", "a pattern is the text of a regular expression")]],
  ["uniqueItems", { uniqueItems: 1 }, [problem("/uniqueItems", "uniqueItems", "the value is a boolean")]],
  ["required", { required: ["a", 1] }, [problem("/required", "required", "the value is an array of texts")]],
  ["dependentRequired", { dependentRequired: { a: "b" } }, [problem("/dependentRequired", "dependentRequired", "the value is a record of arrays of texts")]],
  ["dependentRequired", { dependentRequired: [["a"]] }, [problem("/dependentRequired", "dependentRequired", "the value is a record of arrays of texts")]],
  ...["additionalProperties", "propertyNames", "items", "contains", "not", "if", "then", "else", "unevaluatedItems", "unevaluatedProperties", "contentSchema"].map(
    (keyword) => [keyword, { [keyword]: "a" }, [problem(`/${keyword}`, "", NOT_SCHEMA)]] as const,
  ),
  ...["allOf", "anyOf", "oneOf", "prefixItems"].flatMap(
    (keyword) =>
      [
        [keyword, { [keyword]: [] }, [problem(`/${keyword}`, keyword, ONE_OR_MORE)]],
        [keyword, { [keyword]: true }, [problem(`/${keyword}`, keyword, ONE_OR_MORE)]],
        [keyword, { [keyword]: [true, "a"] }, [problem(`/${keyword}/1`, "", NOT_SCHEMA)]],
      ] as const,
  ),
  // `definitions` is the old name of `$defs`. It is in no list of keywords, but the checker reads its schemas.
  ...["properties", "patternProperties", "dependentSchemas", "$defs", "definitions"].flatMap(
    (keyword) =>
      [
        [keyword, { [keyword]: [] }, [problem(`/${keyword}`, keyword, RECORD)]],
        [keyword, { [keyword]: { "a/b": "a" } }, [problem(`/${keyword}/a~1b`, "", NOT_SCHEMA)]],
      ] as const,
  ),
  ["patternProperties", { patternProperties: { "(": true } }, [problem("/patternProperties", "patternProperties", 'the key "(" is not the text of a regular expression')]],
  // A problem of a document of the option `schemas` has the address of the document.
  ["$ref", true, [problem("/$ref", "$ref", "no schema is at b", "https://example.com/a")], { schemas: { "https://example.com/a": { $ref: "b" } } }],
  ["$id", { $id: "https://example.com/a" }, [problem("", "$id", "two schemas have the address https://example.com/a", "https://example.com/a")], { schemas: { "https://example.com/a": {} } }],
];

// `const` takes each value, so it has no problem.
const NO_PROBLEM = ["const"];

describe("the problems of a schema", () => {
  it.each(PROBLEMS.map(([keyword, schema, problems, options = {}]) => ({ keyword, text: JSON.stringify(schema), schema, problems, options })))("$keyword gives its full problem for the schema $text", ({ schema, problems, options }) => {
    expect(outcomeOf(schema, null, options)).toEqual({ problems });
  });

  it("has a row for each keyword that the reader examines", () => {
    const rows = new Set(PROBLEMS.map(([keyword]) => keyword).filter((keyword) => keyword !== ""));
    expect([...rows, ...NO_PROBLEM].sort()).toEqual([...SUPPORTED_KEYWORDS, "contentSchema", "definitions"].sort());
  });

  it("ignores the value of each other annotation, and refuses no value for it", () => {
    for (const keyword of ANNOTATION_KEYWORDS.filter((word) => word !== "contentSchema")) expect([keyword, outcomeOf({ [keyword]: ["a"] }, 1)]).toEqual([keyword, { errors: [] }]);
    expect(outcomeOf({ contentSchema: false }, 1)).toEqual({ errors: [] });
    expect([...ANNOTATION_KEYWORDS].sort()).toEqual(
      ["$comment", "contentEncoding", "contentMediaType", "contentSchema", "default", "deprecated", "description", "examples", "format", "readOnly", "title", "writeOnly"].sort(),
    );
  });
});
