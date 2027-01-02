/**
 * The check of a value against a JSON Schema of draft 2020-12. `schemaChecker` reads a schema one time and gives a
 * checker. The checker gives a `Result`: the value, or its errors. A bad field has one error or more: one for each keyword
 * that refuses it. Each error has the path and the JSON Pointer of the field.
 *
 * The entry reads a schema as data. It makes no code from a text at run time, so it operates under a content security
 * policy with no `unsafe-eval`. This entry has no dependency, and the other entries do not change.
 */

import { err, ok, type Result } from "./index.js";
import { counted, isStackEnd, regexOf } from "./internal.js";
import { patternBound, type PatternBound } from "./pattern.js";
import { decodeError, fieldOf, formatPointer, isPlainObject, isRecord, kindOf, parsePointer, readStep, type DecodeError, type Decoder, type Fields, type Path, type ValueKind } from "./read.js";

/** A JSON Schema: a record of keywords, or a boolean. The schema `true` accepts each value, and `false` refuses each value. */
export type JsonSchema = boolean | Fields;

/**
 * The error of one bad field. It has the three fields of the `DecodeError` of the entry `/read`, and three more fields.
 * The error does not hold the value, but its path and its pointer hold the keys of the data. When the keys of a record are
 * secret, use only `schemaPointer` in a message.
 */
export interface SchemaError extends DecodeError {
  /** The JSON Pointer (RFC 6901) of the bad field in the value. An empty text is the root value. */
  readonly pointer: string;
  /**
   * The keyword that refuses the field, for example `type` or `required`. A schema `false` at the root gives `false`. A
   * check that stops at a limit gives the name of the limit: `maxDepth`, `maxSteps` or `maxErrors`. A value that JSON does
   * not have gives `values`, the name of the option that refuses it.
   */
  readonly keyword: string;
  /** The JSON Pointer of the keyword in the schema. It goes through each `$ref` on the way, for example `/properties/a/$ref/type`. */
  readonly schemaPointer: string;
}

/** A list of errors with one error or more. A check that refuses a value always has an error. */
export type SchemaErrors = readonly [SchemaError, ...SchemaError[]];

/** A problem of a schema: a keyword with a wrong value, a reference with no target, or a dialect that is not draft 2020-12. */
export interface SchemaProblem {
  /** The address of the document of the problem: a key of the option `schemas`, or an empty text for the schema of the call. */
  readonly document: string;
  /** The JSON Pointer of the keyword in its document. */
  readonly pointer: string;
  /** The keyword of the problem, or the name of the option. A value that is not a schema gives an empty text. */
  readonly keyword: string;
  /** The problem, in words. */
  readonly problem: string;
}

/** A list of problems with one problem or more. */
export type SchemaProblems = readonly [SchemaProblem, ...SchemaProblem[]];

/**
 * The reason that `checkSchema` gives no value. The tag `schema` is a fault of the schema: the function did not read the
 * value. The tag `value` is a value that the schema refuses.
 */
export type SchemaRefusal =
  | { readonly tag: "schema"; readonly problems: SchemaProblems }
  | { readonly tag: "value"; readonly errors: SchemaErrors };

/**
 * The limits of a check. Each limit is a count of 1 or more, so one input always gives the same result. A check with no
 * limit in its options has no limit. The limit `Infinity` is no limit too.
 */
export interface SchemaLimits {
  /**
   * The most levels of schemas in schemas, in the schema and in a check. In a check, each step into a field or an item is
   * one level. Each step through a `$ref`, an `allOf` or another keyword that holds a schema is one level too.
   */
  readonly maxDepth: number;
  /**
   * The most steps of one check. One schema on one place of the value is one step. The checker also counts the compared
   * records and lists, and one step for 16 fields, names or characters that it reads. With the rule `linear` for
   * patterns, it counts the upper bound of the steps of each pattern in the same way.
   *
   * The read of a schema has the same limit. It counts 1000 steps for each new read of a record that is at more than one
   * address. Only a schema that a program made has such records, because JSON text has no shared records.
   */
  readonly maxSteps: number;
  /** The most errors of one check, and the most problems of one schema. A check with more errors gives one more error, which names the limit. */
  readonly maxErrors: number;
}

/**
 * The options for a schema or a value that a different person wrote. With them, each check ends in a short time.
 *
 * - `values` is `json`, so a check accepts only a value that JSON has.
 * - `patterns` is `linear`, so no regular expression needs a very long time.
 * - `maxDepth` is 1000. The stack of Node.js holds more levels, and 64 nested lists through a `$ref` need 127 levels.
 * - `maxSteps` is 10,000,000. A value of some million fields is below it, and a schema that doubles its work is not.
 * - `maxErrors` is 10,000. A person reads fewer errors, and the errors of a full list stay below some megabytes.
 *
 * To change one of them, spread this record: `{ ...UNTRUSTED_OPTIONS, maxSteps: 100_000 }`.
 */
export const UNTRUSTED_OPTIONS: SchemaLimits & { readonly values: "json"; readonly patterns: "linear" } = /* @__PURE__ */ Object.freeze({ values: "json", patterns: "linear", maxDepth: 1000, maxSteps: 10_000_000, maxErrors: 10_000 });

/**
 * The options of `schemaChecker` and `checkSchema`. With no options, a check has no limits, and each regular expression
 * runs. For a schema or a value that a different person wrote, use `UNTRUSTED_OPTIONS`.
 */
export interface SchemaOptions extends Partial<SchemaLimits> {
  /**
   * More schema documents, each at its address. A `$ref` of the schema can refer to them. The checker does not fetch a
   * document. An address is the base URI of its document, and an `$id` of the document adds a second address. The case
   * of the scheme and the host, and the segments `.` and `..`, do not count. An address has no fragment.
   */
  readonly schemas?: Readonly<Record<string, unknown>>;
  /**
   * The rule for the regular expressions of `pattern` and `patternProperties`.
   *
   * - `any`, the default, accepts each regular expression. Some of them need a very long time for a short text.
   * - `linear` accepts a regular expression only when its time cannot grow faster than the text. The rule reads the
   *   syntax when it reads the schema. A pattern that it refuses is a problem of the schema, with the reason.
   */
  readonly patterns?: "any" | "linear";
  /**
   * The rule for a value that JSON does not have, for example a `Date`, `NaN` or a field with the value `undefined`.
   *
   * - `any`, the default, applies the schema to each value as it is. Each object that is not a list is an `object`, also a
   *   `Date` and a `Map`. The keywords of a number accept `NaN`. `required` accepts a field with the value `undefined`.
   * - `json` refuses the value first. A number that is not finite gives one error with the keyword `values`. An
   *   object that is not a list or a plain object (`isPlainObject`) gives one too. The checker applies the schema only to
   *   a value with no such error. A value of `JSON.parse` has none. A value of `enum` or `const` that JSON does not have
   *   is a problem of the schema.
   */
  readonly values?: "any" | "json";
  /** The errors of a bad value: `all`, the default, or `first`. With `first`, the check stops at the first bad field. */
  readonly errors?: "all" | "first";
  /**
   * The rule for a word of a schema that is not a keyword of draft 2020-12, for example a misspelled `requird`.
   *
   * - `ignore`, the default, ignores it, as the specification tells.
   * - `refuse` makes it a problem of the schema. A keyword of `UNSUPPORTED_KEYWORDS` is a problem too, with its reason.
   */
  readonly unknown?: "ignore" | "refuse";
}

/**
 * A checker gives the value when the schema accepts it, or its errors: one for each keyword that refuses a field. The type
 * `T` is a statement of the caller: the checker does not prove that the schema describes `T`.
 */
export type SchemaChecker<T = unknown> = (value: unknown) => Result<T, SchemaErrors>;

// The one table of the keywords. The checker applies an `applied` keyword, and it reads an `annotation` with no effect on a
// value. The word `older` marks the name of `$defs` in older drafts: the checker reads its schemas. The switch of
// `schemaReader` has one case for each of them, and the type check fails for a missing case.
const KEYWORDS = {
  $schema: "applied",
  $id: "applied",
  $ref: "applied",
  $anchor: "applied",
  $dynamicRef: "applied",
  $dynamicAnchor: "applied",
  $defs: "applied",
  allOf: "applied",
  anyOf: "applied",
  oneOf: "applied",
  not: "applied",
  if: "applied",
  then: "applied",
  else: "applied",
  dependentSchemas: "applied",
  prefixItems: "applied",
  items: "applied",
  contains: "applied",
  properties: "applied",
  patternProperties: "applied",
  additionalProperties: "applied",
  propertyNames: "applied",
  unevaluatedItems: "applied",
  unevaluatedProperties: "applied",
  type: "applied",
  enum: "applied",
  const: "applied",
  multipleOf: "applied",
  maximum: "applied",
  exclusiveMaximum: "applied",
  minimum: "applied",
  exclusiveMinimum: "applied",
  maxLength: "applied",
  minLength: "applied",
  pattern: "applied",
  maxItems: "applied",
  minItems: "applied",
  uniqueItems: "applied",
  maxContains: "applied",
  minContains: "applied",
  maxProperties: "applied",
  minProperties: "applied",
  required: "applied",
  dependentRequired: "applied",
  definitions: "older",
  $comment: "annotation",
  title: "annotation",
  description: "annotation",
  default: "annotation",
  deprecated: "annotation",
  readOnly: "annotation",
  writeOnly: "annotation",
  examples: "annotation",
  format: "annotation",
  contentEncoding: "annotation",
  contentMediaType: "annotation",
  contentSchema: "annotation",
} as const;

type Keyword = keyof typeof KEYWORDS;
// The keywords that `schemaReader` reads. The value of `contentSchema` is a schema, so the reader looks for its problems.
type ReadKeyword = { [K in Keyword]: (typeof KEYWORDS)[K] extends "annotation" ? never : K }[Keyword] | "contentSchema";

const isReadKeyword = (key: string): key is ReadKeyword => Object.hasOwn(KEYWORDS, key) && (KEYWORDS[key as Keyword] !== "annotation" || key === "contentSchema");

const keywordsOf = (kind: (typeof KEYWORDS)[Keyword]): readonly string[] => Object.freeze(Object.entries(KEYWORDS).filter((entry) => entry[1] === kind).map(([word]) => word));

/**
 * The keywords of draft 2020-12 that the checker applies. The checker also reads the schemas of `definitions`, the name
 * of `$defs` in older drafts. That word is not a keyword of draft 2020-12, so it is not in the list. The list is frozen.
 */
export const SUPPORTED_KEYWORDS: readonly string[] = /* @__PURE__ */ keywordsOf("applied");

/**
 * The keywords of draft 2020-12 that the checker reads as annotations. They refuse no value. Draft 2020-12 gives
 * `format` and the three content keywords no check by default. The list is frozen.
 */
export const ANNOTATION_KEYWORDS: readonly string[] = /* @__PURE__ */ keywordsOf("annotation");

/** The keywords of draft 2020-12 that the checker does not support, each with the reason. The record is frozen. */
export const UNSUPPORTED_KEYWORDS: Readonly<Record<string, string>> = /* @__PURE__ */ Object.freeze({
  $vocabulary:
    "The checker has one dialect: each vocabulary of draft 2020-12, with format as an annotation. A meta-schema cannot change the vocabularies. A $schema that names a different dialect is a problem of the schema.",
});

// The address of the meta-schema of draft 2020-12, the one dialect of the checker.
const DIALECT = "https://json-schema.org/draft/2020-12/schema";

const TYPES: ReadonlySet<string> = new Set(["null", "boolean", "object", "array", "number", "string", "integer"]);

// A schema after the read: a boolean, or the plan of a record of keywords.
type Node = boolean | Plan;

// The plan of one schema record: the value of each keyword in a checked form. Each plan has the same fields, in the
// same order, so the checker reads them fast.
interface Plan {
  // The base URI of the schema resource of the record.
  base: string;
  // The plan of the same record at a different base URI.
  other: Plan | undefined;
  document: string;
  pointer: string;
  // `true` when the record has `unevaluatedItems` or `unevaluatedProperties`.
  tracks: boolean;
  ref: Node | undefined;
  dynamicRef: Node | undefined;
  // The name of the `$dynamicAnchor` of the first target of `$dynamicRef`, when that target has one.
  dynamicName: string | undefined;
  type: readonly string[] | undefined;
  // The names of `type` for an error.
  typeText: string;
  enum: readonly unknown[] | undefined;
  // The values of `enum` with no value in them, and the lists and the records.
  enumPlain: ReadonlySet<unknown> | undefined;
  enumDeep: readonly unknown[];
  hasConst: boolean;
  const: unknown;
  minLength: number | undefined;
  maxLength: number | undefined;
  pattern: Pattern | undefined;
  minimum: number | undefined;
  maximum: number | undefined;
  exclusiveMinimum: number | undefined;
  exclusiveMaximum: number | undefined;
  multipleOf: number | undefined;
  minItems: number | undefined;
  maxItems: number | undefined;
  uniqueItems: boolean;
  prefixItems: readonly Node[] | undefined;
  items: Node | undefined;
  contains: Node | undefined;
  minContains: number | undefined;
  maxContains: number | undefined;
  minProperties: number | undefined;
  maxProperties: number | undefined;
  required: readonly string[] | undefined;
  dependentRequired: readonly (readonly [string, readonly string[]])[] | undefined;
  properties: ReadonlyMap<string, Node> | undefined;
  // Each pattern: the regular expression, its schema and the text of the pattern in the schema.
  patternProperties: readonly (readonly [Pattern, Node, string])[] | undefined;
  additionalProperties: Node | undefined;
  propertyNames: Node | undefined;
  dependentSchemas: readonly (readonly [string, Node])[] | undefined;
  allOf: readonly Node[] | undefined;
  anyOf: readonly Node[] | undefined;
  oneOf: readonly Node[] | undefined;
  not: Node | undefined;
  if: Node | undefined;
  then: Node | undefined;
  else: Node | undefined;
  unevaluatedItems: Node | undefined;
  unevaluatedProperties: Node | undefined;
  // The text of `enum` and of `const` for an error, made at the first error. An empty text tells that it is too long.
  enumText: string | undefined;
  constText: string | undefined;
}

function blankPlan(base: string, document: string, pointer: string): Plan {
  return {
    base,
    other: undefined,
    document,
    pointer,
    tracks: false,
    ref: undefined,
    dynamicRef: undefined,
    dynamicName: undefined,
    type: undefined,
    typeText: "",
    enum: undefined,
    enumPlain: undefined,
    enumDeep: [],
    hasConst: false,
    const: undefined,
    minLength: undefined,
    maxLength: undefined,
    pattern: undefined,
    minimum: undefined,
    maximum: undefined,
    exclusiveMinimum: undefined,
    exclusiveMaximum: undefined,
    multipleOf: undefined,
    minItems: undefined,
    maxItems: undefined,
    uniqueItems: false,
    prefixItems: undefined,
    items: undefined,
    contains: undefined,
    minContains: undefined,
    maxContains: undefined,
    minProperties: undefined,
    maxProperties: undefined,
    required: undefined,
    dependentRequired: undefined,
    properties: undefined,
    patternProperties: undefined,
    additionalProperties: undefined,
    propertyNames: undefined,
    dependentSchemas: undefined,
    allOf: undefined,
    anyOf: undefined,
    oneOf: undefined,
    not: undefined,
    if: undefined,
    then: undefined,
    else: undefined,
    unevaluatedItems: undefined,
    unevaluatedProperties: undefined,
    enumText: undefined,
    constText: undefined,
  };
}

// A reference that waits for its target: each document must be read before a target is found.
interface Reference {
  readonly plan: Plan;
  readonly keyword: "$ref" | "$dynamicRef";
  readonly text: string;
  readonly pointer: string;
}

// The schemas of one call of `schemaChecker`.
interface Registry {
  // The first plan of each schema record that the read found. One record can be in two places of a schema, below two
  // `$id`. Its references then have two bases, so it has two plans: `other` of the first plan is the second one.
  readonly plans: Map<object, Plan>;
  // The plan of each record with an `$id` that the read is in.
  readonly open: Map<object, Plan>;
  // The schema of each address: a document, or a record with an `$id`.
  readonly roots: Map<string, unknown>;
  // The plan of each `$anchor` and each `$dynamicAnchor`. The key is the address of the resource, `#` and the name.
  readonly anchors: Map<string, Plan>;
  // The plan of each `$dynamicAnchor`, with the same key.
  readonly dynamics: Map<string, Plan>;
  readonly references: Reference[];
  readonly problems: SchemaProblem[];
  readonly maxDepth: number;
  readonly maxSteps: number;
  // The new reads of shared records: the plans that are not the first plan of their record.
  again: number;
  // `true` refuses each pattern that has no linear bound.
  readonly linear: boolean;
  // `true` refuses each constant that JSON does not have.
  readonly json: boolean;
  // `true` refuses each word that is not a keyword.
  readonly strict: boolean;
}

// The parts of a URI reference with no fragment (RFC 3986, appendix B): the scheme, the authority, the path and the query.
const URI = /^(?:([^:/?#]+):)?(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?/;

// This function removes the segments `.` and `..` of a path (RFC 3986, section 5.2.4).
function withoutDots(path: string): string {
  if (!path.includes("/.") && !path.startsWith(".")) return path;
  const parts = path.split("/");
  const out: string[] = [];
  parts.forEach((part, index) => {
    const last = index === parts.length - 1;
    if (part === "..") {
      if (out.length > 1 || (out.length === 1 && out[0] !== "")) out.pop();
      if (last) out.push("");
    } else if (part === ".") {
      if (last) out.push("");
    } else out.push(part);
  });
  return out.join("/");
}

// The case of the scheme and of the host does not count (RFC 3986, section 6.2.2.1), so the text has them in lower case. The
// part of the authority before the last `@` is not the host.
const uriText = (scheme: string | undefined, authority: string | undefined, path: string, query: string | undefined): string => {
  const host = authority === undefined ? 0 : authority.lastIndexOf("@") + 1;
  return `${scheme === undefined ? "" : `${scheme.toLowerCase()}:`}${authority === undefined ? "" : `//${authority.slice(0, host)}${authority.slice(host).toLowerCase()}`}${path}${query ?? ""}`;
};

// This function gives the target of a URI reference with no fragment against a base URI (RFC 3986, section 5.2.2).
// A base can be empty or relative: the target is then relative, and the checker compares the addresses as texts.
function resolveUri(base: string, reference: string): string {
  const [, scheme, authority, path = "", query] = URI.exec(reference) ?? [];
  if (scheme !== undefined) return uriText(scheme, authority, withoutDots(path), query);
  const [, baseScheme, baseAuthority, basePath = "", baseQuery] = URI.exec(base) ?? [];
  if (authority !== undefined) return uriText(baseScheme, authority, withoutDots(path), query);
  if (path === "") return uriText(baseScheme, baseAuthority, basePath, query ?? baseQuery);
  if (path.startsWith("/")) return uriText(baseScheme, baseAuthority, withoutDots(path), query);
  const folder = baseAuthority !== undefined && basePath === "" ? "/" : basePath.slice(0, basePath.lastIndexOf("/") + 1);
  return uriText(baseScheme, baseAuthority, withoutDots(folder + path), query);
}

// This function gives the two parts of a URI reference: the text before the first `#`, and the fragment after it.
function splitFragment(reference: string): readonly [string, string] {
  const hash = reference.indexOf("#");
  return hash < 0 ? [reference, ""] : [reference.slice(0, hash), reference.slice(hash + 1)];
}

/**
 * This function gives the JSON Pointer (RFC 6901) of a path, for example `/items/0/id`.
 *
 * @deprecated Use `formatPointer` of the entry `/read`. It is the same function.
 */
export function pointerText(path: Path): string {
  return formatPointer(path);
}

// A regular expression of a schema. The bound gives the steps that a check counts for it. The source is the text of the
// schema: `regex.source` has a backslash before each `/`.
interface Pattern {
  readonly source: string;
  readonly regex: RegExp;
  readonly bound: PatternBound;
}

// The bound of a pattern that the rule `any` accepts: one read of the text. The time of such a pattern can be longer.
const READ_ONCE: PatternBound = { fixed: 0, perCharacter: 1 };

// This function gives the regular expression of a pattern, or the problem of the pattern under the rule of the options.
function patternOf(registry: Registry, source: string): Pattern | string {
  let regex: RegExp;
  try {
    regex = regexOf(source);
  } catch {
    return "the text of a regular expression";
  }
  const bound = registry.linear ? patternBound(source, regex.unicode) : READ_ONCE;
  return typeof bound === "string" ? `a pattern with a linear time, but ${bound}` : { source, regex, bound };
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((name) => typeof name === "string");

// This function gives the problem of a value of `enum` or `const` under the rule `json`, or `undefined`. A value that JSON
// does not have is equal to no value that the rule accepts. The function reads each list and each record one time, and it
// keeps them in a list and not on the stack. Thus it reads a deep constant to its end, and a constant that holds itself has an end.
function constantProblem(registry: Registry, value: unknown): string | undefined {
  if (!registry.json) return undefined;
  const parts: { readonly part: object; readonly at: Trail }[] = [];
  const seen = new Set<object>();
  // This function gives the problem of one value, and keeps a list or a record for the loop below.
  const read = (item: unknown, at: Trail): string | undefined => {
    if (isJsonScalar(item)) return undefined;
    if (!isJsonPart(item)) {
      const { pointer, expected } = notJson(item, at);
      return `JSON does not have the value${pointer === "" ? "" : ` at ${pointer}`}: it is not ${expected}`;
    }
    if (!seen.has(item)) parts.push({ part: item, at });
    seen.add(item);
    return undefined;
  };
  let problem = read(value, undefined);
  for (const { part, at } of parts) {
    const names = Array.isArray(part) ? undefined : Object.keys(part);
    const count = names?.length ?? (part as readonly unknown[]).length;
    for (let index = 0; index < count && problem === undefined; index++) {
      const key = names === undefined ? index : (names[index] as string);
      problem = read((part as Fields)[key], { up: at, key });
    }
    if (problem !== undefined) break;
  }
  return problem;
}

// One schema to read: its place in the documents, and the count of the schemas around it.
interface Unread {
  readonly raw: unknown;
  readonly base: string;
  readonly document: string;
  readonly pointer: string;
  readonly depth: number;
}

// This function reads one schema and each schema below it. The schemas that it is in wait in a list, not on the stack of
// the program, so a deep schema does not fill the stack.
function readSchema(registry: Registry, unread: Unread): Node {
  const open: Generator<Unread, Node, Node>[] = [];
  let reader = schemaReader(registry, unread);
  let step = reader.next();
  for (;;) {
    if (step.done !== true) {
      open.push(reader);
      reader = schemaReader(registry, step.value);
      step = reader.next();
      continue;
    }
    const outer = open.pop();
    if (outer === undefined) return step.value;
    reader = outer;
    step = reader.next(step.value);
  }
}

// The steps of a new read of a shared record. The read makes one more plan, and it looks through the other plans of the record.
const STEPS_OF_A_NEW_READ = 1000;

// This function reads one schema. It asks for the node of each schema below it with `yield`. It gives the plan of a
// record, or the boolean. A problem goes to the registry, and the read continues, so one call gives each problem of a schema.
function* schemaReader(registry: Registry, { raw, base: parentBase, document, pointer, depth }: Unread): Generator<Unread, Node, Node> {
  if (typeof raw === "boolean") return raw;
  if (!isRecord(raw)) {
    registry.problems.push({ document, pointer, keyword: "", problem: `a schema is a record or a boolean, not ${kindOf(raw)}` });
    return true;
  }
  // A record that holds itself, with a relative `$id`, has a new address at each level. Its first plan is the plan of each level.
  const outer = registry.open.get(raw);
  if (outer !== undefined) return outer;
  if (depth > registry.maxDepth) {
    registry.problems.push({ document, pointer, keyword: "maxDepth", problem: `the schema has more than ${counted(registry.maxDepth, "level")}` });
    return true;
  }

  let base = parentBase;
  const bad = (keyword: string, problem: string): void => {
    registry.problems.push({ document, pointer: `${pointer}${formatPointer([keyword])}`, keyword, problem });
  };
  if (Object.hasOwn(raw, "$id")) {
    const id = raw["$id"];
    const [uri, fragment] = typeof id === "string" ? splitFragment(id) : ["", "#"];
    if (fragment !== "") bad("$id", "an $id is a text with no fragment");
    else {
      base = resolveUri(parentBase, uri);
      const other = registry.roots.get(base);
      if (other !== undefined && other !== raw) bad("$id", `two schemas have the address ${base}`);
      else registry.roots.set(base, raw);
    }
  }
  const first = registry.plans.get(raw);
  const known = planWith(first, base);
  if (known !== undefined) return known;
  // A schema that a program made can have one record at a count of addresses that doubles at each level.
  if (first !== undefined && ++registry.again * STEPS_OF_A_NEW_READ > registry.maxSteps) {
    if (!registry.problems.some((problem) => problem.keyword === "maxSteps")) registry.problems.push({ document, pointer, keyword: "maxSteps", problem: `the read of the schema has more than ${registry.maxSteps} steps, because it has shared records at too many addresses` });
    return first;
  }
  const plan = blankPlan(base, document, pointer);
  if (first === undefined) registry.plans.set(raw, plan);
  else [plan.other, first.other] = [first.other, plan];
  if (Object.hasOwn(raw, "$id")) registry.open.set(raw, plan);
  const below = (value: unknown, ...keys: (string | number)[]): Unread => ({ raw: value, base, document, pointer: `${pointer}${formatPointer(keys)}`, depth: depth + 1 });

  for (const key of Object.keys(raw)) {
    const value = raw[key];
    if (!isReadKeyword(key)) {
      // An annotation, or a word that draft 2020-12 does not have. The checker ignores it, as the specification tells.
      if (registry.strict && !Object.hasOwn(KEYWORDS, key)) bad(key, (fieldOf(UNSUPPORTED_KEYWORDS, key) as string | undefined) ?? "draft 2020-12 has no keyword with this name, so the checker does not apply it");
      continue;
    }
    switch (key) {
      case "$schema":
        if (typeof value !== "string" || splitFragment(value)[0] !== DIALECT || splitFragment(value)[1] !== "") bad(key, `the dialect of the checker is ${DIALECT}`);
        break;
      case "$anchor":
      case "$dynamicAnchor":
        if (typeof value !== "string" || !/^[A-Za-z_][-\w.]*$/.test(value)) bad(key, "an anchor is a name: a letter or _, then letters, digits, -, _ and .");
        else {
          const name = `${base}#${value}`;
          const other = registry.anchors.get(name);
          if (other !== undefined && other !== plan) bad(key, `two schemas have the anchor ${name}`);
          registry.anchors.set(name, plan);
          if (key === "$dynamicAnchor") registry.dynamics.set(name, plan);
        }
        break;
      case "$ref":
      case "$dynamicRef":
        if (typeof value !== "string") bad(key, "a reference is a text");
        else registry.references.push({ plan, keyword: key, text: value, pointer: `${pointer}/${key}` });
        break;
      case "type": {
        const names: readonly unknown[] = Array.isArray(value) ? value : [value];
        if (names.length > 0 && names.every((name): name is string => typeof name === "string" && TYPES.has(name))) {
          plan.type = [...new Set(names)];
          plan.typeText = plan.type.join(" or ");
        } else bad(key, "a type is one of null, boolean, object, array, number, string and integer, or an array of them");
        break;
      }
      case "enum":
        if (!Array.isArray(value)) bad(key, "an enum is an array");
        else {
          plan.enum = value;
          // The set finds `NaN`, but `NaN` is equal to no value.
          plan.enumPlain = new Set(value.filter((item) => !isPart(item) && !Number.isNaN(item)));
          plan.enumDeep = value.filter(isPart);
          const problem = constantProblem(registry, value);
          if (problem !== undefined) bad(key, problem);
        }
        break;
      case "const": {
        plan.hasConst = true;
        plan.const = value;
        const problem = constantProblem(registry, value);
        if (problem !== undefined) bad(key, problem);
        break;
      }
      case "minLength":
      case "maxLength":
      case "minItems":
      case "maxItems":
      case "minContains":
      case "maxContains":
      case "minProperties":
      case "maxProperties":
        if (isCount(value)) plan[key] = value;
        else bad(key, "the value is an integer of 0 or more");
        break;
      case "minimum":
      case "maximum":
      case "exclusiveMinimum":
      case "exclusiveMaximum":
        if (typeof value === "number" && Number.isFinite(value)) plan[key] = value;
        else bad(key, "the value is a number");
        break;
      case "multipleOf":
        if (typeof value === "number" && Number.isFinite(value) && value > 0) plan.multipleOf = value;
        else bad(key, "the value is a number more than 0");
        break;
      case "pattern": {
        const regex = typeof value === "string" ? patternOf(registry, value) : "the text of a regular expression";
        if (typeof regex === "string") bad(key, `a pattern is ${regex}`);
        else plan.pattern = regex;
        break;
      }
      case "uniqueItems":
        if (typeof value === "boolean") plan.uniqueItems = value;
        else bad(key, "the value is a boolean");
        break;
      case "required":
        if (isNames(value)) plan.required = [...new Set(value)];
        else bad(key, "the value is an array of texts");
        break;
      case "dependentRequired":
        if (isRecord(value) && Object.values(value).every(isNames)) plan.dependentRequired = Object.entries(value as Record<string, string[]>).map(([name, names]) => [name, [...new Set(names)]]);
        else bad(key, "the value is a record of arrays of texts");
        break;
      case "additionalProperties":
      case "propertyNames":
      case "items":
      case "contains":
      case "not":
      case "if":
      case "then":
      case "else":
      case "unevaluatedItems":
      case "unevaluatedProperties":
        plan[key] = yield below(value, key);
        break;
      case "contentSchema":
        // An annotation: the checker reads the schema, so each problem of it shows, and applies it to no value.
        yield below(value, key);
        break;
      case "allOf":
      case "anyOf":
      case "oneOf":
      case "prefixItems":
        if (Array.isArray(value) && value.length > 0) {
          const nodes: Node[] = [];
          for (let index = 0; index < value.length; index++) nodes.push(yield below(value[index], key, index));
          plan[key] = nodes;
        } else bad(key, "the value is an array of one schema or more");
        break;
      case "properties":
      case "patternProperties":
      case "dependentSchemas":
      case "$defs":
      case "definitions": {
        // `definitions` is the name of `$defs` before draft 2019-09. The meta-schema of draft 2020-12 keeps it.
        if (!isRecord(value)) {
          bad(key, "the value is a record of schemas");
          break;
        }
        const entries: (readonly [string, Node])[] = [];
        for (const name of Object.keys(value)) entries.push([name, yield below(value[name], key, name)]);
        if (key === "properties") plan.properties = new Map(entries);
        else if (key === "dependentSchemas") plan.dependentSchemas = entries;
        else if (key === "patternProperties") {
          const patterns: (readonly [Pattern, Node, string])[] = [];
          for (const [source, node] of entries) {
            const regex = patternOf(registry, source);
            if (typeof regex === "string") bad(key, `the key ${JSON.stringify(source)} is not ${regex}`);
            else patterns.push([regex, node, source]);
          }
          plan.patternProperties = patterns;
        }
        break;
      }
      case "$id":
        // The code before the loop reads it, because each other keyword needs the base URI.
        break;
      default:
        key satisfies never;
    }
  }
  plan.tracks = plan.unevaluatedItems !== undefined || plan.unevaluatedProperties !== undefined;
  registry.open.delete(raw);
  return plan;
}

// This function gives the plan of a record at one base URI, from the first plan of the record.
function planWith(first: Plan | undefined, base: string): Plan | undefined {
  let plan = first;
  while (plan !== undefined && plan.base !== base) plan = plan.other;
  return plan;
}

// This function gives the plan of a schema record at a place with the base URI `base`. A record with an `$id` has its own base.
function planAt(registry: Registry, raw: unknown, base: string): Plan | undefined {
  const first = isRecord(raw) ? registry.plans.get(raw) : undefined;
  if (first === undefined) return undefined;
  const id = fieldOf(raw, "$id");
  return planWith(first, typeof id === "string" ? resolveUri(base, splitFragment(id)[0]) : base);
}

// This function gives the plan of the schema at an address. The address of a record is its own base URI, or the base URI of
// the place that holds the record.
function planOfAddress(registry: Registry, address: string): Plan | undefined {
  const root = registry.roots.get(address);
  return (isRecord(root) ? planWith(registry.plans.get(root), address) : undefined) ?? planAt(registry, root, address);
}

// This function gives the key of an anchor. A document of the option `schemas` can have an `$id` of its own. Its anchors
// are then at that address, and not at the address of the option.
const anchorKey = (registry: Registry, address: string, name: string): string => `${planOfAddress(registry, address)?.base ?? address}#${name}`;

// This function finds the schema of an address and a fragment. A fragment is empty, a JSON Pointer or the name of an anchor.
function findSchema(registry: Registry, address: string, fragment: string): Node | undefined {
  if (fragment !== "" && !fragment.startsWith("/")) return registry.anchors.get(anchorKey(registry, address, fragment));
  const steps = parsePointer(fragment);
  if (steps === undefined || !registry.roots.has(address)) return undefined;
  let current = registry.roots.get(address);
  let plan = planOfAddress(registry, address);
  // The base URI, the document and the JSON Pointer in the document of the last schema record on the way.
  let base = address;
  let document = address;
  let pointer = "";
  for (const step of steps) {
    if (plan !== undefined) [base, document, pointer] = [plan.base, plan.document, plan.pointer];
    current = readStep(current, step);
    pointer += formatPointer([step]);
    plan = planAt(registry, current, base);
  }
  if (typeof current === "boolean") return current;
  if (!isRecord(current)) return undefined;
  // The target can be a record that no keyword of the specification holds, for example a value of `examples`. It is read now.
  return plan ?? readSchema(registry, { raw: current, base, document, pointer, depth: 1 });
}

// This function gives each reference its target. The list of references grows when a target is read for the first time.
function linkReferences(registry: Registry): void {
  for (let index = 0; index < registry.references.length; index++) {
    const { plan, keyword, text, pointer } = registry.references[index] as Reference;
    const [uri, encoded] = splitFragment(text);
    const address = uri === "" ? plan.base : resolveUri(plan.base, uri);
    let fragment: string;
    try {
      fragment = decodeURIComponent(encoded);
    } catch {
      fragment = encoded;
    }
    const target = findSchema(registry, address, fragment);
    if (target === undefined) registry.problems.push({ document: plan.document, pointer, keyword, problem: `no schema is at ${text}` });
    else if (keyword === "$ref") plan.ref = target;
    else {
      plan.dynamicRef = target;
      if (registry.dynamics.get(anchorKey(registry, address, fragment)) === target) plan.dynamicName = fragment;
    }
  }
}

// The schemas that a plan applies to the same value, each with its keyword. A loop of them never ends, because no step goes
// into the value. The keywords `then` and `else` have no effect with no `if`.
function* samePlace(plan: Plan): Generator<readonly [keyword: string, node: Node | undefined]> {
  yield ["$ref", plan.ref];
  yield ["$dynamicRef", plan.dynamicRef];
  for (const word of ["allOf", "anyOf", "oneOf"] as const) for (const node of plan[word] ?? []) yield [word, node];
  yield ["not", plan.not];
  if (plan.if !== undefined) for (const word of ["if", "then", "else"] as const) yield [word, plan[word]];
  for (const [, node] of plan.dependentSchemas ?? []) yield ["dependentSchemas", node];
}

// This function adds a problem for each loop of schemas on the same value, for example `{ "$ref": "#" }`. The place of the
// problem is the keyword that closes the loop.
function findLoops(registry: Registry): void {
  const open = new Set<Plan>();
  const closed = new Set<Plan>();
  // The walk keeps its own list of the open plans, so a long chain of references does not fill the stack.
  const walk: { readonly plan: Plan; readonly next: ReturnType<typeof samePlace> }[] = [];
  const enter = (plan: Plan): void => {
    open.add(plan);
    walk.push({ plan, next: samePlace(plan) });
  };
  const search = (start: Plan): void => {
    if (!closed.has(start)) enter(start);
    for (let top = walk.at(-1); top !== undefined; top = walk.at(-1)) {
      const step = top.next.next();
      if (step.done === true) {
        walk.pop();
        open.delete(top.plan);
        closed.add(top.plan);
        continue;
      }
      const [keyword, next] = step.value;
      if (typeof next === "object" && !closed.has(next)) {
        if (!open.has(next)) enter(next);
        else registry.problems.push({ document: top.plan.document, pointer: `${top.plan.pointer}/${keyword}`, keyword, problem: "the schema refers to itself with no step into the value, so a check never ends" });
      }
    }
  };
  for (const first of registry.plans.values()) for (let plan: Plan | undefined = first; plan !== undefined; plan = plan.other) search(plan);
}

// The path of a field in the value, as a list from the field up to the root. A check makes the array only for an error.
type Trail = { readonly up: Trail; readonly key: string | number } | undefined;

// The path of a schema in the check, as a list from the schema up to the root: the keyword of each step, and its key or index.
type Step = { readonly up: Step; readonly word: string; readonly key: string | number | undefined } | undefined;

const stepOf = (up: Step, word: string, key?: string | number): Step => ({ up, word, key });

// The fields or the items of one value that the schemas of one record examined. `unevaluatedProperties` and
// `unevaluatedItems` read it. `all` tells that a keyword examined each field or item. `count` is the number of first
// items that `prefixItems` examined. `keys` holds the other names and indexes.
interface Seen {
  all: boolean;
  count: number;
  keys: Set<string | number> | undefined;
  // The fields and the items that a schema examined, and that then failed. Only a record that already fails reads them,
  // so a bad field does not also give an error of `unevaluatedProperties` at each field above it.
  tried: Seen | undefined;
}

const blankSeen = (): Seen => ({ all: false, count: 0, keys: undefined, tried: undefined });

// This function adds the fields and the items of `source` to `target`. It does not read `tried` of `source`.
function addSeen(target: Seen, source: Seen): void {
  target.all ||= source.all;
  target.count = Math.max(target.count, source.count);
  if (source.keys !== undefined) {
    target.keys ??= new Set();
    for (const key of source.keys) target.keys.add(key);
  }
}

// The state of one call of a checker.
interface Run {
  // The base URI of each schema resource that the check is in, from the outermost to the innermost. `$dynamicRef` reads it.
  readonly scope: string[];
  readonly dynamics: ReadonlyMap<string, Plan>;
  // The target of each reference that the check is in, with its value. The check refuses a second entry of the same pair.
  readonly active: { readonly plan: Plan; readonly value: unknown }[];
  readonly limits: SchemaLimits;
  // The levels that the check is in.
  depth: number;
  // The steps that the check can still do.
  steps: number;
  // The errors in all lists of the check, also in the lists of `anyOf` and `oneOf` that wait for their result.
  held: number;
  // The loops that the check found. A loop refuses the value. A keyword that turns a refusal into a yes reads this count.
  loops: number;
  // `true` while `anyOf` or `oneOf` collects the errors of its schemas.
  collects: boolean;
  // `true` gives one error for `anyOf` and `oneOf`: the error of the schema that read the most of the value.
  readonly picks: boolean;
}

const blankRun = (dynamics: ReadonlyMap<string, Plan>, limits: SchemaLimits, steps: number, picks: boolean): Run => ({ scope: [], dynamics, active: [], limits, depth: 0, steps, held: 0, loops: 0, collects: false, picks });

// The end of a check at a limit. The checker throws it out of all its levels, and gives an error in its place.
class Stop {
  readonly limit: keyof SchemaLimits;
  // The number of the limit, when it is not the number of the options.
  readonly most: number | undefined;
  constructor(limit: keyof SchemaLimits, most?: number) {
    this.limit = limit;
    this.most = most;
  }
}

function spend(run: Run, steps: number): void {
  run.steps -= steps;
  if (run.steps < 0) throw new Stop("maxSteps");
}

// The steps of a loop with little work at each turn, for example the read of the names of a record.
const smallSteps = (count: number): number => count >>> 4;

// This function tells if a pattern matches a text. It first counts the steps of the bound of the pattern. The count can be
// larger than 32 bits, so it does not use `smallSteps`.
function matches(run: Run, pattern: Pattern, text: string): boolean {
  spend(run, Math.floor((pattern.bound.fixed + pattern.bound.perCharacter * text.length) / 16));
  return pattern.regex.test(text);
}

function fault(at: Trail, from: Step, keyword: string, ownStep: boolean, expected: string, found: ValueKind, key?: string): SchemaError {
  // The trail goes from the field up to the root, so the path is made in the reverse order. A missing field `key` is the last part.
  const path: (string | number)[] = key === undefined ? [] : [key];
  for (let trail = at; trail !== undefined; trail = trail.up) path.push(trail.key);
  path.reverse();
  let schemaPointer = ownStep ? `/${keyword}` : "";
  for (let step = from; step !== undefined; step = step.up) schemaPointer = `/${step.word}${step.key === undefined ? "" : formatPointer([step.key])}${schemaPointer}`;
  return { path, expected, found, pointer: formatPointer(path), keyword, schemaPointer };
}

// This function adds one error to a list of the check.
function hold(run: Run, errors: SchemaError[], error: SchemaError): void {
  spend(run, smallSteps(error.pointer.length + error.schemaPointer.length));
  errors.push(error);
  run.held++;
}

// This function tells if a schema that refuses the value ends its check. It ends with no list of errors, and with full lists.
const isFull = (run: Run, errors: SchemaError[] | undefined): boolean => errors === undefined || run.held >= run.limits.maxErrors;

// The most levels of a comparison with no limit. A value with more levels is a value that holds itself.
const MOST_COMPARED_LEVELS = 100_000;

// Two lists or two records that a comparison is in. `names` has the fields of the records. `next` is the next index of the
// lists or of the names.
interface Compared {
  readonly left: Fields;
  readonly right: Fields;
  readonly names: readonly string[] | undefined;
  readonly count: number;
  next: number;
}

// This function tells if two JSON values are equal. The order of the fields of a record does not count. The levels that it
// is in wait in a list, not on the stack of the program, so a deep value does not fill the stack.
function sameValue(run: Run, a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!isPair(a, b)) return false;
  const most = Math.min(run.limits.maxDepth - run.depth + 1, MOST_COMPARED_LEVELS);
  const open: Compared[] = [];
  let pair = comparedOf(run, a, b);
  while (pair !== undefined) {
    if (open.length >= most) throw new Stop("maxDepth", most === MOST_COMPARED_LEVELS ? most : undefined);
    if (pair.next === pair.count) {
      pair = open.pop();
      if (pair === undefined) return true;
      continue;
    }
    const key: string | number = pair.names === undefined ? pair.next : (pair.names[pair.next] as string);
    pair.next++;
    if (pair.names !== undefined && !Object.hasOwn(pair.right, key)) return false;
    const [left, right]: readonly unknown[] = [pair.left[key], pair.right[key]];
    if (left === right) continue;
    if (!isPair(left, right)) return false;
    open.push(pair);
    pair = comparedOf(run, left, right);
  }
  return false;
}

// This function starts the comparison of two lists or two records. A different kind or a different count gives `undefined`.
function comparedOf(run: Run, left: unknown, right: unknown): Compared | undefined {
  spend(run, 1);
  const names = Array.isArray(left) ? undefined : Object.keys(left as Fields);
  const count = names?.length ?? (left as readonly unknown[]).length;
  if (Array.isArray(right) !== (names === undefined) || count !== (names === undefined ? (right as readonly unknown[]).length : Object.keys(right as Fields).length)) return undefined;
  spend(run, smallSteps(count));
  return { left: left as Fields, right: right as Fields, names, count, next: 0 };
}

// This function tells if a value is a list or a record, so it can hold more values.
const isPart = (value: unknown): value is object => typeof value === "object" && value !== null;
const isPair = (a: unknown, b: unknown): boolean => isPart(a) && isPart(b);

// The most levels and the most parts of a value that its text holds.
const MOST_TEXT_LEVELS = 64;
const MOST_TEXT_PARTS = 10_000;

// This function gives a text of a value. Two equal values have the same text, also when the order of their fields is
// different. The text reads only the first levels and the first parts: a deep value does not fill the stack, and a value
// that holds one record many times does not double the text at each level.
function textOfValue(run: Run, value: unknown, level: number, read: { parts: number }): string {
  if (typeof value === "string") {
    spend(run, smallSteps(value.length));
    return `${value.length}:${value}`;
  }
  if (typeof value !== "object" || value === null) return typeof value === "function" ? "function" : String(value);
  if (level > MOST_TEXT_LEVELS || read.parts > MOST_TEXT_PARTS) return "...";
  spend(run, 1);
  if (Array.isArray(value)) {
    const length = Math.min(value.length, MOST_TEXT_PARTS);
    spend(run, smallSteps(length));
    let text = `[${value.length}:`;
    for (let index = 0; index < length && ++read.parts <= MOST_TEXT_PARTS; index++) text += `${textOfValue(run, value[index], level + 1, read)},`;
    return `${text}]`;
  }
  const keys = Object.keys(value).sort();
  spend(run, smallSteps(keys.length));
  let text = `{${keys.length}:`;
  for (const key of keys) {
    if (++read.parts > MOST_TEXT_PARTS) break;
    text += `${textOfValue(run, key, level, read)}=${textOfValue(run, (value as Fields)[key], level + 1, read)},`;
  }
  return `${text}}`;
}

// This function tells if each item of an array is different from each other item. It compares two records or lists only
// when their texts are the same, so the count of comparisons does not grow with the square of the items.
function allDifferent(run: Run, items: readonly unknown[]): boolean {
  spend(run, smallSteps(items.length));
  const plain = new Set<unknown>();
  const deep = new Map<string, unknown[]>();
  for (const item of items) {
    if (typeof item === "object" && item !== null) {
      const text = textOfValue(run, item, 1, { parts: 0 });
      const others = deep.get(text);
      if (others === undefined) deep.set(text, [item]);
      else {
        for (const other of others) if (sameValue(run, other, item)) return false;
        others.push(item);
      }
    } else {
      if (plain.has(item)) return false;
      plain.add(item);
    }
  }
  return true;
}

// This function gives the length of a text in Unicode code points. A surrogate pair is one code point. The home of this
// count is `textLength` of `@mark1russell7/text`. This copy stays, because the package has no dependency.
function codePoints(text: string): number {
  let count = text.length;
  for (let index = 0; index < text.length - 1; index++) {
    const unit = text.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff && (text.charCodeAt(index + 1) & 0xfc00) === 0xdc00) {
      count--;
      index++;
    }
  }
  return count;
}

// This function gives a number as an integer and a power of ten, from the shortest decimal text of the number.
function decimalOf(value: number): readonly [bigint, number] {
  const [mantissa = "0", exponent = "0"] = String(value).split("e");
  const [whole = "0", fraction = ""] = mantissa.split(".");
  return [BigInt(whole + fraction), Number(exponent) - fraction.length];
}

// This function tells if a number is a multiple of a step. The arithmetic is exact on the decimal text of each number,
// so 0.3 is a multiple of 0.1, and a large number does not overflow. The home of exact fractions is `@mark1russell7/rational`.
// This small copy stays, because the package has no dependency. A property test compares it with a second calculation.
function isMultiple(value: number, step: number): boolean {
  if (Number.isSafeInteger(value) && Number.isSafeInteger(step)) return value % step === 0;
  const [a, aPower] = decimalOf(value);
  const [b, bPower] = decimalOf(step);
  const low = Math.min(aPower, bPower);
  return (a * 10n ** BigInt(aPower - low)) % (b * 10n ** BigInt(bPower - low)) === 0n;
}

function isType(type: string, value: unknown): boolean {
  switch (type) {
    case "null":
      return value === null;
    case "array":
      return Array.isArray(value);
    case "object":
      return isRecord(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    default:
      return typeof value === type;
  }
}

// The most characters of a value of the schema in an error.
const MOST_SHORT_TEXT = 60;

// This function gives the text of a value of the schema for an error, or an empty text for a long text. It counts the
// parts first, so a large value makes no large text.
function shortText(value: unknown): string {
  const open: unknown[] = [value];
  for (let count = 0; open.length > 0; count++) {
    const part = open.pop();
    if (count === MOST_SHORT_TEXT || typeof part === "bigint" || (typeof part === "string" && part.length > MOST_SHORT_TEXT)) return "";
    if (typeof part !== "object" || part === null) continue;
    const parts: readonly unknown[] = Array.isArray(part) ? part : Object.values(part);
    if (parts.length > MOST_SHORT_TEXT) return "";
    open.push(...parts);
  }
  const text = JSON.stringify(value) as string | undefined;
  return text !== undefined && text.length <= MOST_SHORT_TEXT ? text : "";
}

// This function gives the words of `pattern` for an error. A long pattern does not go into each error.
const patternWords = ({ source }: Pattern): string => (source.length <= MOST_SHORT_TEXT ? `a text that matches ${source}` : "a text that matches the pattern of the schema");

function enumWords(plan: Plan, values: readonly unknown[]): string {
  if (values.length === 0) return "no value";
  const text = (plan.enumText ??= shortText(values));
  if (text === "" && values.length === 1) return "the one value of the schema";
  return text === "" ? `one of the ${values.length} values of the schema` : `one of ${text.slice(1, -1)}`;
}

function constWords(plan: Plan): string {
  const text = (plan.constText ??= shortText(plan.const));
  return text === "" ? "the constant of the schema" : text;
}

const isJsonScalar = (value: unknown): boolean =>
  value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));

const isJsonPart = (value: unknown): value is readonly unknown[] | Fields => Array.isArray(value) || isPlainObject(value);

// The error of a value that is not a scalar and not a part of JSON.
const notJson = (value: unknown, at: Trail): SchemaError =>
  fault(at, undefined, "values", false, typeof value === "number" ? "a finite number" : "a JSON value", kindOf(value));

// This function tells if JSON has a value, with each value in it. It adds one error for each value that JSON does not have,
// until the list is full. The level of the value is `depth`.
function isJson(run: Run, value: unknown, at: Trail, depth: number, errors: SchemaError[]): boolean {
  if (isJsonScalar(value)) return true;
  if (!isJsonPart(value)) {
    hold(run, errors, notJson(value, at));
    return false;
  }
  if (depth > run.limits.maxDepth) throw new Stop("maxDepth");
  spend(run, 1);
  const names = Array.isArray(value) ? undefined : Object.keys(value);
  const count = names?.length ?? (value as readonly unknown[]).length;
  spend(run, smallSteps(count));
  let valid = true;
  for (let index = 0; index < count && (valid || !isFull(run, errors)); index++) {
    const key = names === undefined ? index : (names[index] as string);
    if (!isJson(run, (value as Fields)[key], { up: at, key }, depth + 1, errors)) valid = false;
  }
  return valid;
}

// This function tells if a schema accepts a value. With `errors`, it examines each keyword and adds one error for each
// bad field, until the lists are full. With no `errors`, it stops at the first bad field. When the schema accepts the
// value, `seen` of the schema above gets the fields and the items that this schema examined.
//
// Each level of a check has a frame of this function and of one more function on the stack. Thus the keywords are in
// functions of their own, and a frame holds only the names of its keywords. Each of these functions gives `false` for a
// value that it refuses. At the first `false` with full lists of errors, or with no list, the check of the plan ends.
function accepts(node: Node, value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, seen: Seen | undefined): boolean {
  spend(run, 1);
  if (typeof node === "boolean") {
    if (!node && errors !== undefined) hold(run, errors, fault(at, from, from?.word ?? "false", false, "no value", kindOf(value)));
    return node;
  }
  if (++run.depth > run.limits.maxDepth) throw new Stop("maxDepth");
  const entered = run.scope[run.scope.length - 1] !== node.base;
  if (entered) run.scope.push(node.base);
  const local: Seen | undefined = node.tracks || seen !== undefined ? blankSeen() : undefined;
  let valid = true;
  keywords: {
    if (node.ref !== undefined && !acceptsTarget(node.ref, "$ref", value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (node.dynamicRef !== undefined && !acceptsTarget(dynamicTarget(node, node.dynamicRef, run), "$dynamicRef", value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (!acceptsKind(node, value, at, from, run, errors)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (Array.isArray(value) ? !acceptsList(node, value, at, from, run, errors, local) : isRecord(value) && !acceptsRecord(node, value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (node.dependentSchemas !== undefined && isRecord(value) && !acceptsDependents(node.dependentSchemas, value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (node.allOf !== undefined && !acceptsAllOf(node.allOf, value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (node.anyOf !== undefined && !acceptsOneOf(node.anyOf, "anyOf", value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (node.oneOf !== undefined && !acceptsOneOf(node.oneOf, "oneOf", value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    if (node.not !== undefined) {
      const loops = run.loops;
      const accepted = accepts(node.not, value, undefined, undefined, run, undefined, undefined);
      if (accepted || run.loops !== loops) {
        valid = false;
        if (refuse(run, errors, value, at, from, "not", accepted ? "a value that the schema of not refuses" : LOOP_WORDS)) break keywords;
      }
    }
    if (node.if !== undefined && !acceptsChoice(node, node.if, value, at, from, run, errors, local)) {
      valid = false;
      if (isFull(run, errors)) break keywords;
    }
    // These two keywords come last: they read what each other keyword of the record examined. When the record already
    // fails, the fields of the schemas that failed also count, so the errors do not repeat a bad field.
    if (node.tracks && local !== undefined && !acceptsRest(node, value, at, from, run, errors, local, valid ? undefined : local.tried)) valid = false;
  }
  if (entered) run.scope.pop();
  run.depth--;
  if (seen !== undefined && local !== undefined) giveSeen(seen, local, valid, run, errors !== undefined);
  return valid;
}

// This function gives the fields and the items of a schema to the schema above it.
function giveSeen(seen: Seen, local: Seen, valid: boolean, run: Run, collects: boolean): void {
  spend(run, smallSteps((local.keys?.size ?? 0) + (local.tried?.keys?.size ?? 0)));
  if (valid) addSeen(seen, local);
  // A schema that fails gives no annotations. Its fields go only to `tried`, which changes the errors and not the result.
  else if (collects) addSeen((seen.tried ??= blankSeen()), local);
  if (collects && local.tried !== undefined) addSeen((seen.tried ??= blankSeen()), local.tried);
}

// This function records one bad field in the list of errors, if there is one. It gives `true` when the check stops.
function refuse(run: Run, errors: SchemaError[] | undefined, value: unknown, at: Trail, from: Step, keyword: string, expected: string, key?: string): boolean {
  if (errors !== undefined) hold(run, errors, fault(at, from, keyword, true, expected, key === undefined ? kindOf(value) : "undefined", key));
  return isFull(run, errors);
}

// The expected value of a check that a loop stops. A schema in a loop gives no answer, so `not`, `if`, `contains` and `oneOf`
// do not read its refusal as a yes: they refuse the value too.
const LOOP_WORDS = "a check that ends, but the schema and the value make a loop";

// This function applies the target of a reference. A target that the check is already in, on the same value, is a loop: a
// `$dynamicRef` can make a loop that the read of the schema does not see, and an object that holds itself makes a loop
// too. The loop is an error, not a check that never ends.
function acceptsTarget(target: Node, word: "$ref" | "$dynamicRef", value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  if (typeof target === "boolean") return accepts(target, value, at, stepOf(from, word), run, errors, local);
  spend(run, smallSteps(run.active.length));
  if (isActive(run, target, value)) {
    run.loops++;
    refuse(run, errors, value, at, from, word, LOOP_WORDS);
    return false;
  }
  run.active.push({ plan: target, value });
  const valid = accepts(target, value, at, stepOf(from, word), run, errors, local);
  run.active.pop();
  return valid;
}

function isActive(run: Run, plan: Plan, value: unknown): boolean {
  for (const entry of run.active) if (entry.plan === plan && Object.is(entry.value, value)) return true;
  return false;
}

// This function gives the target of `$dynamicRef`: the anchor of the outermost schema resource of the check that has the name.
function dynamicTarget(plan: Plan, target: Node, run: Run): Node {
  if (plan.dynamicName === undefined) return target;
  spend(run, smallSteps(run.scope.length));
  for (const base of run.scope) {
    const outer = run.dynamics.get(`${base}#${plan.dynamicName}`);
    if (outer !== undefined) return outer;
  }
  return target;
}

// The keywords of one value with no value in it: `type`, `enum`, `const`, and the keywords of a text and of a number.
function acceptsKind(plan: Plan, value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): boolean {
  let valid = true;
  if (plan.type !== undefined && !plan.type.some((type) => isType(type, value))) {
    valid = false;
    if (refuse(run, errors, value, at, from, "type", plan.typeText)) return valid;
  }
  if (plan.enum !== undefined) {
    if (!isInEnum(plan, value, run)) {
      valid = false;
      if (refuse(run, errors, value, at, from, "enum", enumWords(plan, plan.enum))) return valid;
    }
  }
  if (plan.hasConst && !sameValue(run, plan.const, value)) {
    valid = false;
    if (refuse(run, errors, value, at, from, "const", constWords(plan))) return valid;
  }
  if (typeof value === "string") return acceptsText(plan, value, at, from, run, errors) && valid;
  return (typeof value !== "number" || !Number.isFinite(value) || acceptsNumber(plan, value, at, from, run, errors)) && valid;
}

// This function tells if `enum` has a value. A value with no value in it needs one look at a set.
function isInEnum(plan: Plan, value: unknown, run: Run): boolean {
  if (!isPart(value)) return plan.enumPlain?.has(value) === true;
  spend(run, smallSteps(plan.enumDeep.length));
  return plan.enumDeep.some((item) => sameValue(run, item, value));
}

function acceptsText(plan: Plan, value: string, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): boolean {
  let valid = true;
  if (plan.minLength !== undefined && value.length < plan.minLength * 2) {
    spend(run, smallSteps(value.length));
    if (codePoints(value) < plan.minLength) {
      valid = false;
      if (refuse(run, errors, value, at, from, "minLength", `a text of ${counted(plan.minLength, "character")} or more`)) return valid;
    }
  }
  if (plan.maxLength !== undefined && value.length > plan.maxLength) {
    spend(run, smallSteps(value.length));
    if (codePoints(value) > plan.maxLength) {
      valid = false;
      if (refuse(run, errors, value, at, from, "maxLength", `a text of ${counted(plan.maxLength, "character")} or fewer`)) return valid;
    }
  }
  if (plan.pattern !== undefined) {
    if (!matches(run, plan.pattern, value)) {
      valid = false;
      refuse(run, errors, value, at, from, "pattern", patternWords(plan.pattern));
    }
  }
  return valid;
}

function acceptsNumber(plan: Plan, value: number, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): boolean {
  let valid = true;
  // This function records one bad number. It gives `true` when the check stops.
  const bad = (keyword: string, expected: string): boolean => {
    valid = false;
    return refuse(run, errors, value, at, from, keyword, expected);
  };
  if (plan.minimum !== undefined && value < plan.minimum && bad("minimum", `a number of ${plan.minimum} or more`)) return false;
  if (plan.maximum !== undefined && value > plan.maximum && bad("maximum", `a number of ${plan.maximum} or less`)) return false;
  if (plan.exclusiveMinimum !== undefined && value <= plan.exclusiveMinimum && bad("exclusiveMinimum", `a number more than ${plan.exclusiveMinimum}`)) return false;
  if (plan.exclusiveMaximum !== undefined && value >= plan.exclusiveMaximum && bad("exclusiveMaximum", `a number less than ${plan.exclusiveMaximum}`)) return false;
  if (plan.multipleOf !== undefined && !isMultiple(value, plan.multipleOf)) bad("multipleOf", `a multiple of ${plan.multipleOf}`);
  return valid;
}

// The keywords of a list. This function gives `false` at once when the check stops.
function acceptsList(plan: Plan, items: readonly unknown[], at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  let valid = acceptsCounts(plan, items, at, from, run, errors);
  if (!valid && isFull(run, errors)) return false;
  const first = plan.prefixItems === undefined ? 0 : Math.min(plan.prefixItems.length, items.length);
  for (let index = 0; index < first; index++) {
    if (accepts((plan.prefixItems as readonly Node[])[index] as Node, items[index], { up: at, key: index }, stepOf(from, "prefixItems", index), run, errors, undefined)) continue;
    if (isFull(run, errors)) return false;
    valid = false;
  }
  if (local !== undefined) local.count = Math.max(local.count, first);
  if (plan.items !== undefined) {
    for (let index = plan.prefixItems?.length ?? 0; index < items.length; index++) {
      if (accepts(plan.items, items[index], { up: at, key: index }, stepOf(from, "items"), run, errors, undefined)) continue;
      if (isFull(run, errors)) return false;
      valid = false;
    }
    if (local !== undefined) local.all = true;
  }
  return (plan.contains === undefined || acceptsContains(plan, plan.contains, items, at, from, run, errors, local)) && valid;
}

function acceptsCounts(plan: Plan, items: readonly unknown[], at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): boolean {
  let valid = true;
  if (plan.minItems !== undefined && items.length < plan.minItems) {
    valid = false;
    if (refuse(run, errors, items, at, from, "minItems", `${counted(plan.minItems, "item")} or more`)) return valid;
  }
  if (plan.maxItems !== undefined && items.length > plan.maxItems) {
    valid = false;
    if (refuse(run, errors, items, at, from, "maxItems", `${counted(plan.maxItems, "item")} or fewer`)) return valid;
  }
  if (plan.uniqueItems && !allDifferent(run, items)) {
    valid = false;
    refuse(run, errors, items, at, from, "uniqueItems", "items that are all different");
  }
  return valid;
}

function acceptsContains(plan: Plan, node: Node, items: readonly unknown[], at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  const loops = run.loops;
  let count = 0;
  for (let index = 0; index < items.length; index++) {
    if (!accepts(node, items[index], undefined, undefined, run, undefined, undefined)) continue;
    count++;
    if (local !== undefined) (local.keys ??= new Set()).add(index);
  }
  if (run.loops !== loops) {
    refuse(run, errors, items, at, from, "contains", LOOP_WORDS);
    return false;
  }
  let valid = true;
  const least = plan.minContains ?? 1;
  if (count < least) {
    valid = false;
    if (refuse(run, errors, items, at, from, plan.minContains === undefined ? "contains" : "minContains", `${counted(least, "item")} or more that the schema of contains accepts`)) return valid;
  }
  if (plan.maxContains !== undefined && count > plan.maxContains) {
    valid = false;
    refuse(run, errors, items, at, from, "maxContains", `${counted(plan.maxContains, "item")} or fewer that the schema of contains accepts`);
  }
  return valid;
}

// The keywords of a record, with no `dependentSchemas`. This function gives `false` at once when the check stops.
function acceptsRecord(plan: Plan, value: Fields, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  const keys = Object.keys(value);
  spend(run, smallSteps(keys.length));
  let valid = acceptsNames(plan, value, keys, at, from, run, errors);
  if ((!valid && isFull(run, errors)) || (plan.properties === undefined && plan.patternProperties === undefined && plan.additionalProperties === undefined)) return valid;
  for (const key of keys) {
    const property = plan.properties?.get(key);
    if (property !== undefined && !accepts(property, value[key], { up: at, key }, stepOf(from, "properties", key), run, errors, undefined)) {
      if (isFull(run, errors)) return false;
      valid = false;
    }
    const matched = plan.patternProperties === undefined ? 0 : acceptsPatterns(plan.patternProperties, value[key], key, at, from, run, errors);
    if (matched < 0) {
      if (isFull(run, errors)) return false;
      valid = false;
    }
    if (property !== undefined || matched !== 0) {
      if (local !== undefined) (local.keys ??= new Set()).add(key);
    } else if (plan.additionalProperties !== undefined && !accepts(plan.additionalProperties, value[key], { up: at, key }, stepOf(from, "additionalProperties"), run, errors, undefined)) {
      if (isFull(run, errors)) return false;
      valid = false;
    }
  }
  if (plan.additionalProperties !== undefined && local !== undefined) local.all = true;
  return valid;
}

// This function applies `patternProperties` to one field. It gives 0 when no pattern matches the name of the field, 1 when
// each schema of a pattern that matches accepts the field, and -1 when one of them refuses it.
function acceptsPatterns(patterns: NonNullable<Plan["patternProperties"]>, value: unknown, key: string, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): -1 | 0 | 1 {
  let result: -1 | 0 | 1 = 0;
  for (let index = 0; index < patterns.length; index++) {
    const pattern = patterns[index] as (typeof patterns)[number];
    spend(run, 1);
    if (!matches(run, pattern[0], key)) continue;
    if (accepts(pattern[1], value, { up: at, key }, stepOf(from, "patternProperties", pattern[2]), run, errors, undefined)) result ||= 1;
    else {
      result = -1;
      if (isFull(run, errors)) return result;
    }
  }
  return result;
}

function acceptsDependents(schemas: NonNullable<Plan["dependentSchemas"]>, value: Fields, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  let valid = true;
  spend(run, smallSteps(schemas.length));
  for (const [key, node] of schemas) {
    if (!Object.hasOwn(value, key) || accepts(node, value, at, stepOf(from, "dependentSchemas", key), run, errors, local)) continue;
    if (isFull(run, errors)) return false;
    valid = false;
  }
  return valid;
}

// The keywords that read only the names of the fields.
function acceptsNames(plan: Plan, value: Fields, keys: readonly string[], at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): boolean {
  let valid = true;
  // This function records one bad field. It gives `true` when the check stops.
  const bad = (keyword: string, expected: string, key?: string): boolean => {
    valid = false;
    return refuse(run, errors, value, at, from, keyword, expected, key);
  };
  if (plan.minProperties !== undefined && keys.length < plan.minProperties && bad("minProperties", `${counted(plan.minProperties, "field")} or more`)) return false;
  if (plan.maxProperties !== undefined && keys.length > plan.maxProperties && bad("maxProperties", `${counted(plan.maxProperties, "field")} or fewer`)) return false;
  if (plan.required !== undefined) {
    spend(run, smallSteps(plan.required.length));
    for (const name of plan.required) if (!Object.hasOwn(value, name) && bad("required", "a value", name)) return false;
  }
  if (plan.dependentRequired !== undefined) {
    spend(run, smallSteps(plan.dependentRequired.length));
    for (const [key, names] of plan.dependentRequired) {
      if (!Object.hasOwn(value, key)) continue;
      spend(run, smallSteps(names.length));
      for (const name of names) if (!Object.hasOwn(value, name) && bad("dependentRequired", `a value, because the field ${key} is present`, name)) return false;
    }
  }
  if (plan.propertyNames === undefined) return valid;
  for (const key of keys) {
    const before = errors?.length ?? 0;
    if (accepts(plan.propertyNames, key, { up: at, key }, stepOf(from, "propertyNames"), run, errors, undefined)) continue;
    // The place of the error is the field, so its words tell that the name is bad, and not the value.
    for (let index = before; errors !== undefined && index < errors.length; index++) {
      const error = errors[index] as SchemaError;
      errors[index] = { ...error, expected: `a field name: ${error.expected}` };
    }
    if (isFull(run, errors)) return false;
    valid = false;
  }
  return valid;
}

function acceptsAllOf(nodes: readonly Node[], value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  let valid = true;
  for (let index = 0; index < nodes.length; index++) {
    if (accepts(nodes[index] as Node, value, at, stepOf(from, "allOf", index), run, errors, local)) continue;
    if (isFull(run, errors)) return false;
    valid = false;
  }
  return valid;
}

// The keywords `if`, `then` and `else`.
function acceptsChoice(plan: Plan, test: Node, value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  const loops = run.loops;
  const word = accepts(test, value, undefined, undefined, run, undefined, local) ? "then" : "else";
  if (run.loops !== loops) {
    refuse(run, errors, value, at, from, "if", LOOP_WORDS);
    return false;
  }
  const node = plan[word];
  return node === undefined || accepts(node, value, at, stepOf(from, word), run, errors, local);
}

// The keywords `anyOf` and `oneOf`. The errors of the schemas show only when no schema accepts the value. Thus the first
// pass only counts the schemas that accept the value, and the second pass collects the errors. A check with annotations has
// one pass. A keyword in the second pass of a keyword above it has one pass too, so each schema runs two times at most.
// The last schema collects its errors in the first pass: when it accepts the value, it gives no error, so no work is lost.
//
// The errors wait in a list of their own, which counts for the limit of errors. A schema after a full list gives only a yes
// or a no.
function acceptsOneOf(nodes: readonly Node[], word: "anyOf" | "oneOf", value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  const branch: SchemaError[] = [];
  const loops = run.loops;
  const collects = run.collects;
  // The errors of the last schema, when they come in the first pass.
  let ending: SchemaError[] | undefined;
  let count = 0;
  for (let pass = errors === undefined || local !== undefined || collects ? 2 : 1; pass <= 2 && count === 0; pass++) {
    run.collects = collects || pass === 2;
    for (let index = 0; index < nodes.length - (ending === undefined ? 0 : 1); index++) {
      if (pass === 1 && count === 0 && index === nodes.length - 1 && !isFull(run, errors)) {
        ending = [];
        if (accepts(nodes[index] as Node, value, at, stepOf(from, word, index), run, ending, undefined)) count++;
        // The errors before them come in the second pass, so these errors do not count until then.
        run.held = run.picks ? 0 : run.held - ending.length;
        break;
      }
      const list = pass === 1 || isFull(run, errors) ? undefined : branch;
      const accepted = accepts(nodes[index] as Node, value, at, list === undefined ? undefined : stepOf(from, word, index), run, list, local);
      // With the mode `picks`, each schema gives its first error, and `endOneOf` selects one of them.
      if (run.picks && list !== undefined) run.held = 0;
      if (!accepted) continue;
      count++;
      // With no annotations to collect, the first schema of `anyOf` that accepts the value ends the keyword.
      if (word === "anyOf" ? local === undefined : count === 2) break;
    }
  }
  run.collects = collects;
  for (let index = 0; count === 0 && ending !== undefined && index < ending.length && !isFull(run, errors); index++) {
    branch.push(ending[index] as SchemaError);
    if (!run.picks) run.held++;
  }
  if (word === "oneOf" && count === 1 && run.loops !== loops) {
    if (!run.picks) run.held -= branch.length;
    refuse(run, errors, value, at, from, word, LOOP_WORDS);
    return false;
  }
  return endOneOf(count, branch, word, value, at, from, run, errors);
}

// This function gives the result of `anyOf` or `oneOf` from the count of the schemas that accept the value.
function endOneOf(count: number, branch: SchemaError[], word: "anyOf" | "oneOf", value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined): boolean {
  const expected = word === "anyOf" ? "a value that a schema of anyOf accepts" : count === 0 ? "a value that one schema of oneOf accepts" : "a value that only one schema of oneOf accepts";
  if (run.picks) {
    const [first] = branch;
    if (count === 0 && errors !== undefined && first !== undefined) {
      hold(run, errors, pickedError(first, branch, expected));
      return false;
    }
  } else if (count === 0 && errors !== undefined) for (const error of branch) errors.push(error);
  else run.held -= branch.length;
  if (word === "anyOf" ? count > 0 : count === 1) return true;
  if (!isFull(run, errors)) refuse(run, errors, value, at, from, word, expected);
  return false;
}

// The most characters of the joined words of some errors.
const MOST_JOINED_TEXT = 200;

// This function selects one error from the first error of each schema of `anyOf` or `oneOf`. The error with the longest path
// is from the schema that read the most of the value. Errors at the same place join their expected values, so the error
// names each permitted value, for example `string or null`. Words that are too long become `expected`.
function pickedError(first: SchemaError, branch: readonly SchemaError[], expected: string): SchemaError {
  const deepest = branch.reduce((best, error) => (error.path.length > best.path.length ? error : best), first);
  const words = new Set(branch.filter(({ pointer }) => pointer === deepest.pointer).map((error) => error.expected));
  // A schema `false` permits no value, so it adds no words to the words of the other schemas.
  if (words.size > 1) words.delete("no value");
  const text = [...words].join(" or ");
  return { ...deepest, expected: text.length <= MOST_JOINED_TEXT || words.size === 1 ? text : expected };
}

// The keywords `unevaluatedItems` and `unevaluatedProperties`. `tried` has the fields and the items of the schemas that failed.
function acceptsRest(plan: Plan, value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen, tried: Seen | undefined): boolean {
  let valid = true;
  const word = Array.isArray(value) ? "unevaluatedItems" : "unevaluatedProperties";
  const node = plan[word];
  if (node === undefined || (word === "unevaluatedProperties" && !isRecord(value))) return true;
  const rest = local.all || tried?.all === true ? [] : restOf(value, run, local, tried);
  for (let index = 0; index < rest.length; index++) {
    const key = rest[index] as string | number;
    if (accepts(node, (value as Fields)[key], { up: at, key }, stepOf(from, word), run, errors, undefined)) continue;
    if (isFull(run, errors)) return false;
    valid = false;
  }
  local.all = true;
  return valid;
}

// This function gives the indexes of a list, or the names of the fields of a record, that no schema examined.
function restOf(value: unknown, run: Run, local: Seen, tried: Seen | undefined): readonly (string | number)[] {
  const isSeen = (key: string | number): boolean => local.keys?.has(key) === true || tried?.keys?.has(key) === true;
  if (!Array.isArray(value)) {
    const keys = Object.keys(value as Fields);
    spend(run, smallSteps(keys.length));
    return keys.filter((key) => !isSeen(key));
  }
  spend(run, smallSteps(value.length));
  const rest: number[] = [];
  for (let index = Math.max(local.count, tried?.count ?? 0); index < value.length; index++) if (!isSeen(index)) rest.push(index);
  return rest;
}

const LIMITS = ["maxDepth", "maxSteps", "maxErrors"] as const;
const LIMIT_WORDS = { maxDepth: "level", maxSteps: "step", maxErrors: "error" } as const;

// This function gives the limits of a call. An option with a bad value is a problem, because the options can come from a remote caller.
function limitsOf(options: SchemaOptions, problems: SchemaProblem[]): SchemaLimits {
  const limits = { maxDepth: Infinity, maxSteps: Infinity, maxErrors: Infinity };
  const bad = (keyword: string, problem: string): void => {
    problems.push({ document: "", pointer: "", keyword, problem });
  };
  for (const name of LIMITS) {
    // JSON writes `Infinity` as `null`, so `null` is a bad value and not an absent option.
    const value: unknown = options[name] === undefined ? Infinity : options[name];
    if (value === Infinity || (isCount(value) && value > 0)) limits[name] = value;
    else bad(name, `the option ${name} is an integer of 1 or more, or Infinity`);
  }
  const { patterns = "any", values = "any", errors = "all", unknown = "ignore" } = options;
  if (!["any", "linear"].includes(patterns)) bad("patterns", "the option patterns is any or linear");
  if (!["any", "json"].includes(values)) bad("values", "the option values is any or json");
  if (!["all", "first"].includes(errors)) bad("errors", "the option errors is all or first");
  if (!["ignore", "refuse"].includes(unknown)) bad("unknown", "the option unknown is ignore or refuse");
  return limits;
}

// The error of a check that stopped at a limit. It is an error of the full value, so its path is the root.
function limitError(limit: keyof SchemaLimits, value: unknown, expected: string): SchemaError {
  return { path: [], expected, found: kindOf(value), pointer: "", keyword: limit, schemaPointer: "" };
}

// The checker with one error of each checker. `schemaDecoder` uses it. For `anyOf` and `oneOf`, it selects the best error.
const DECODER_CHECKERS: WeakMap<SchemaChecker<never>, SchemaChecker<never>> = /* @__PURE__ */ new WeakMap();

function checkerOf<T>(root: Node, dynamics: ReadonlyMap<string, Plan>, limits: SchemaLimits, mode: "all" | "first" | "picked", json: boolean): SchemaChecker<T> {
  // The mode `all` looks for one error more than the limit, because a full list with no more errors is complete.
  const own: SchemaLimits = { ...limits, maxErrors: mode === "all" ? limits.maxErrors + 1 : 1 };
  return (value) => {
    const errors: SchemaError[] = [];
    const run = blankRun(dynamics, own, limits.maxSteps, mode === "picked");
    try {
      if ((!json || isJson(run, value, undefined, 1, errors)) && accepts(root, value, undefined, undefined, run, errors, undefined)) return ok(value as T);
      if (errors.length > limits.maxErrors) throw new Stop("maxErrors");
    } catch (reason) {
      errors.length = Math.min(errors.length, limits.maxErrors);
      if (reason instanceof Stop) errors.push(limitError(reason.limit, value, `a check of ${counted(reason.most ?? limits[reason.limit], LIMIT_WORDS[reason.limit])} or fewer`));
      else if (isStackEnd(reason)) errors.push(limitError("maxDepth", value, "a check with fewer levels, because the stack of the program is full"));
      else throw reason;
    }
    // A check that refuses a value has an error: each `false` of `accepts` with a list adds one.
    return err(errors as [SchemaError, ...SchemaError[]]);
  };
}

/**
 * This function reads a schema of draft 2020-12 and gives its checker. A schema with a problem gives each problem, and
 * no checker. Do not change the schema after the call.
 *
 * The checker reads only the own fields of a record, so a key, for example `__proto__` or `constructor`, is a usual key. A
 * missing field has the error of `required` at its own path, and its found kind is `undefined`.
 *
 * The schema describes a value of JSON. For a value that a program made, set the option `values` to `json`. The check then
 * refuses a `Date`, `NaN` and each other value that JSON does not have. With no option, `type: "object"` accepts a `Date`.
 *
 * The checker does these operations in a different way from a usual library:
 *
 * - It makes no code from a text at run time. It reads the schema into a plan of data.
 * - `multipleOf` is exact on the decimal text of each number. Thus 0.3 is a multiple of 0.1.
 * - `minLength` and `maxLength` count Unicode code points.
 * - A `$ref` has its target in the schema or in the option `schemas`. The checker does not fetch a document.
 * - `format` and the content keywords are annotations: they refuse no value.
 *
 * With no options, a check has no limits. A schema can double its work at each reference, and a pattern can need a very
 * long time. For a schema or a value that a different person wrote, use `UNTRUSTED_OPTIONS`. A check that comes to a limit
 * stops, and refuses the value. Its last error has the name of the limit as its keyword, and the root as its path. A value
 * with too many levels for the stack of the program gives the error of `maxDepth`, also with no options.
 *
 * @param schema - The schema: a record of keywords or a boolean. A `$schema` names draft 2020-12, or is absent.
 * @param options - More schema documents for the references, the rule for patterns, the limits and the mode of the errors.
 */
export function schemaChecker<T = unknown>(schema: unknown, options: SchemaOptions = {}): Result<SchemaChecker<T>, SchemaProblems> {
  const problems: SchemaProblem[] = [];
  const limits = limitsOf(options, problems);
  if (hasProblem(problems)) return err(problems);
  const registry: Registry = {
    plans: new Map(),
    open: new Map(),
    roots: new Map(),
    anchors: new Map(),
    dynamics: new Map(),
    references: [],
    problems,
    maxDepth: limits.maxDepth,
    maxSteps: limits.maxSteps,
    again: 0,
    linear: options.patterns === "linear",
    json: options.values === "json",
    strict: options.unknown === "refuse",
  };
  let root: Node = true;
  try {
    root = readDocuments(registry, schema, options.schemas ?? {});
  } catch (reason) {
    if (!isStackEnd(reason)) throw reason;
    problems.push({ document: "", pointer: "", keyword: "maxDepth", problem: "the schema has more levels than the stack of the program holds" });
  }
  if (problems.length > limits.maxErrors) {
    problems.length = limits.maxErrors;
    problems.push({ document: "", pointer: "", keyword: "maxErrors", problem: `the schema has more than ${counted(limits.maxErrors, "problem")}` });
  }
  if (hasProblem(problems)) return err(problems);
  const checker = checkerOf<T>(root, registry.dynamics, limits, options.errors ?? "all", registry.json);
  DECODER_CHECKERS.set(checker as SchemaChecker<never>, checkerOf<never>(root, registry.dynamics, limits, "picked", registry.json));
  return ok(checker);
}

const hasProblem = (problems: readonly SchemaProblem[]): problems is SchemaProblems => problems.length > 0;

// The checkers that `cachedSchemaChecker` keeps: for each schema record, one for each record of options.
const CACHED_CHECKERS: WeakMap<object, WeakMap<SchemaOptions, Result<SchemaChecker<never>, SchemaProblems>>> = /* @__PURE__ */ new WeakMap();
const NO_OPTIONS: SchemaOptions = {};

/**
 * This function gives the result of `schemaChecker`, and keeps it for the next call with the same schema record and the same
 * record of options. Use it where a schema comes in at each call, for example in a component. Then no caller needs a cache.
 *
 * The same record is the same object, not an equal one. Keep the options in a constant, for example `UNTRUSTED_OPTIONS`: a
 * new record at each call reads the schema again. Do not change the schema or the options after the first use. The cache
 * does not keep a schema in memory that the program does not use.
 *
 * @param schema - The schema, as for `schemaChecker`. A schema that is not a record is read at each call.
 * @param options - The options, as for `schemaChecker`.
 */
export function cachedSchemaChecker<T = unknown>(schema: unknown, options: SchemaOptions = NO_OPTIONS): Result<SchemaChecker<T>, SchemaProblems> {
  if (!isRecord(schema)) return schemaChecker<T>(schema, options);
  let kept = CACHED_CHECKERS.get(schema);
  if (kept === undefined) CACHED_CHECKERS.set(schema, (kept = new WeakMap()));
  let result = kept.get(options) as Result<SchemaChecker<T>, SchemaProblems> | undefined;
  if (result === undefined) kept.set(options, (result = schemaChecker<T>(schema, options)) as Result<SchemaChecker<never>, SchemaProblems>);
  return result;
}

// This function reads the schema and each document of the option `schemas`, and links their references.
function readDocuments(registry: Registry, schema: unknown, schemas: Readonly<Record<string, unknown>>): Node {
  registry.roots.set("", schema);
  const root = readSchema(registry, { raw: schema, base: "", document: "", pointer: "", depth: 1 });
  for (const [address, document] of Object.entries(schemas)) {
    const [text, fragment] = splitFragment(address);
    // A `$ref` has its target in the normal form, so the address needs the same form.
    const uri = resolveUri("", text);
    if (fragment !== "") registry.problems.push({ document: address, pointer: "", keyword: "schemas", problem: "the address of a document has no fragment" });
    else if (registry.roots.has(uri) && registry.roots.get(uri) !== document) registry.problems.push({ document: address, pointer: "", keyword: "$id", problem: `two schemas have the address ${uri}` });
    else {
      registry.roots.set(uri, document);
      readSchema(registry, { raw: document, base: uri, document: address, pointer: "", depth: 1 });
    }
  }
  linkReferences(registry);
  findLoops(registry);
  return root;
}

/**
 * This function makes a decoder of the entry `/read` from a checker. The decoder gives one error of the checker as a
 * `DecodeError`. It stops at the first bad field, also with a checker that gives all errors. Thus the checker goes where a
 * decoder goes, for example in the shape of `decodeFields`.
 *
 * When no schema of `anyOf` or `oneOf` accepts the value, the error is from the schema that read the most of the value.
 * Schemas that refuse the same field join their expected values, for example `string or null`.
 *
 * @param checker - A checker of `schemaChecker`, or a function of a program that gives a list of errors. When that list is
 * empty, the decoder refuses the value with an error at its root.
 */
export function schemaDecoder<T>(checker: (value: unknown) => Result<T, readonly SchemaError[]>): Decoder<T> {
  const check = (DECODER_CHECKERS.get(checker as SchemaChecker<never>) as SchemaChecker<T> | undefined) ?? checker;
  return (value) => {
    const result = check(value);
    if (result.tag === "ok") return result;
    const [first] = result.error;
    return err(first === undefined ? decodeError([], "a value that the checker accepts", value) : { path: first.path, expected: first.expected, found: first.found });
  };
}

/**
 * This function checks one value against a schema of draft 2020-12, in one call. Its parameters and its result are data,
 * so a remote caller can use it. It reads the schema at each call: for many values, make one checker with
 * `schemaChecker`.
 *
 * For a schema or a value from a remote caller, use `UNTRUSTED_OPTIONS`.
 *
 * @param schema - The schema: a record of keywords or a boolean, as for `schemaChecker`.
 * @param value - The value to check. The result holds the same value, with no copy.
 * @param options - The same options as for `schemaChecker`. They are data too, but do not take them from a remote caller:
 *   the options select the limits and the rule for patterns.
 * @returns The value, or the reason of the refusal: each problem of the schema, or each error of the value.
 */
export function checkSchema(schema: unknown, value: unknown, options: SchemaOptions = {}): Result<unknown, SchemaRefusal> {
  const checker = schemaChecker(schema, options);
  if (checker.tag === "err") return err({ tag: "schema", problems: checker.error });
  const result = checker.value(value);
  return result.tag === "ok" ? result : err({ tag: "value", errors: result.error });
}
