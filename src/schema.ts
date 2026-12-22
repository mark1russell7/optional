/**
 * The check of a value against a JSON Schema of draft 2020-12. `schemaChecker` reads a schema one time and gives a
 * checker. The checker gives a `Result`: the value, or one error for each bad field, with its path and its JSON Pointer.
 *
 * The entry reads a schema as data. It makes no code from a text at run time, so it operates under a content security
 * policy with no `unsafe-eval`. This entry has no dependency, and the other entries do not change.
 */

import { err, ok, type Result } from "./index.js";
import { isRecord, kindOf, type DecodeError, type Decoder, type Fields, type Path, type ValueKind } from "./read.js";

/** A JSON Schema: a record of keywords, or a boolean. The schema `true` accepts each value, and `false` refuses each value. */
export type JsonSchema = boolean | Fields;

/**
 * The error of one bad field. It has the three fields of the `DecodeError` of the entry `/read`, and three more fields.
 * The error does not hold the value, so a message of the error does not show the data.
 */
export interface SchemaError extends DecodeError {
  /** The JSON Pointer (RFC 6901) of the bad field in the value. An empty text is the root value. */
  readonly pointer: string;
  /** The keyword that refuses the field, for example `type` or `required`. A schema `false` at the root gives `false`. */
  readonly keyword: string;
  /** The JSON Pointer of the keyword in the schema. It goes through each `$ref` on the way, for example `/properties/a/$ref/type`. */
  readonly schemaPointer: string;
}

/** A problem of a schema: a keyword with a wrong value, a reference with no target, or a dialect that is not draft 2020-12. */
export interface SchemaProblem {
  /** The address of the document of the problem: a key of the option `schemas`, or an empty text for the schema of the call. */
  readonly document: string;
  /** The JSON Pointer of the keyword in its document. */
  readonly pointer: string;
  /** The keyword of the problem. A value that is not a schema gives an empty text. */
  readonly keyword: string;
  /** The problem, in words. */
  readonly problem: string;
}

/**
 * The reason that `checkSchema` gives no value. The tag `schema` is a fault of the schema: the function did not read the
 * value. The tag `value` is a value that the schema refuses.
 */
export type SchemaRefusal =
  | { readonly tag: "schema"; readonly problems: readonly SchemaProblem[] }
  | { readonly tag: "value"; readonly errors: readonly SchemaError[] };

/** The options of `schemaChecker` and `checkSchema`. */
export interface SchemaOptions {
  /**
   * More schema documents, each at its address. A `$ref` of the schema can refer to them. The checker does not fetch a
   * document. An address is the base URI of its document, and an `$id` of the document adds a second address.
   */
  readonly schemas?: Readonly<Record<string, unknown>>;
}

/**
 * A checker gives the value when the schema accepts it, or one error for each bad field. The type `T` is a statement of
 * the caller: the checker does not prove that the schema describes `T`.
 */
export type SchemaChecker<T = unknown> = (value: unknown) => Result<T, readonly SchemaError[]>;

/** The keywords of draft 2020-12 that the checker applies. */
export const SUPPORTED_KEYWORDS: readonly string[] = [
  "$schema",
  "$id",
  "$ref",
  "$anchor",
  "$dynamicRef",
  "$dynamicAnchor",
  "$defs",
  "allOf",
  "anyOf",
  "oneOf",
  "not",
  "if",
  "then",
  "else",
  "dependentSchemas",
  "prefixItems",
  "items",
  "contains",
  "properties",
  "patternProperties",
  "additionalProperties",
  "propertyNames",
  "unevaluatedItems",
  "unevaluatedProperties",
  "type",
  "enum",
  "const",
  "multipleOf",
  "maximum",
  "exclusiveMaximum",
  "minimum",
  "exclusiveMinimum",
  "maxLength",
  "minLength",
  "pattern",
  "maxItems",
  "minItems",
  "uniqueItems",
  "maxContains",
  "minContains",
  "maxProperties",
  "minProperties",
  "required",
  "dependentRequired",
];

/**
 * The keywords of draft 2020-12 that the checker reads as annotations. They refuse no value. Draft 2020-12 gives
 * `format` and the three content keywords no check by default.
 */
export const ANNOTATION_KEYWORDS: readonly string[] = [
  "$comment",
  "title",
  "description",
  "default",
  "deprecated",
  "readOnly",
  "writeOnly",
  "examples",
  "format",
  "contentEncoding",
  "contentMediaType",
  "contentSchema",
];

/** The keywords of draft 2020-12 that the checker does not support, each with the reason. */
export const UNSUPPORTED_KEYWORDS: Readonly<Record<string, string>> = {
  $vocabulary:
    "The checker has one dialect: each vocabulary of draft 2020-12, with format as an annotation. A meta-schema cannot change the vocabularies. A $schema that names a different dialect is a problem of the schema.",
};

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
  document: string;
  pointer: string;
  // `true` when the record has `unevaluatedItems` or `unevaluatedProperties`.
  tracks: boolean;
  ref: Node | undefined;
  dynamicRef: Node | undefined;
  // The name of the `$dynamicAnchor` of the first target of `$dynamicRef`, when that target has one.
  dynamicName: string | undefined;
  type: readonly string[] | undefined;
  enum: readonly unknown[] | undefined;
  hasConst: boolean;
  const: unknown;
  minLength: number | undefined;
  maxLength: number | undefined;
  pattern: RegExp | undefined;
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
  patternProperties: readonly (readonly [RegExp, Node, string])[] | undefined;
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
}

function blankPlan(base: string, document: string, pointer: string): Plan {
  return {
    base,
    document,
    pointer,
    tracks: false,
    ref: undefined,
    dynamicRef: undefined,
    dynamicName: undefined,
    type: undefined,
    enum: undefined,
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
  // The plan of each schema record that the read found.
  readonly plans: Map<object, Plan>;
  // The schema of each address: a document, or a record with an `$id`.
  readonly roots: Map<string, unknown>;
  // The plan of each `$anchor` and each `$dynamicAnchor`. The key is the address of the resource, `#` and the name.
  readonly anchors: Map<string, Plan>;
  // The plan of each `$dynamicAnchor`, with the same key.
  readonly dynamics: Map<string, Plan>;
  readonly references: Reference[];
  readonly problems: SchemaProblem[];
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

const uriText = (scheme: string | undefined, authority: string | undefined, path: string, query: string | undefined): string =>
  `${scheme === undefined ? "" : `${scheme}:`}${authority === undefined ? "" : `//${authority}`}${path}${query ?? ""}`;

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

const pointerToken = (key: string | number): string => String(key).replaceAll("~", "~0").replaceAll("/", "~1");

/**
 * This function gives the JSON Pointer (RFC 6901) of a path, for example `/items/0/id`. The root path gives an empty
 * text. A `~` of a key becomes `~0`, and a `/` becomes `~1`.
 */
export function pointerText(path: Path): string {
  return path.map((part) => `/${pointerToken(part)}`).join("");
}

// This function makes the regular expression of a pattern. It tries the Unicode mode first, as the specification
// recommends. A pattern that only the old mode reads, for example `\-`, gets the old mode.
function regexOf(source: string): RegExp | undefined {
  try {
    return new RegExp(source, "u");
  } catch {
    try {
      return new RegExp(source);
    } catch {
      return undefined;
    }
  }
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((name) => typeof name === "string");

// This function reads one schema and each schema below it. It gives the plan of a record, or the boolean. A problem
// goes to the registry, and the read continues, so one call gives each problem of a schema.
function readSchema(registry: Registry, raw: unknown, parentBase: string, document: string, pointer: string): Node {
  if (typeof raw === "boolean") return raw;
  if (!isRecord(raw)) {
    registry.problems.push({ document, pointer, keyword: "", problem: `a schema is a record or a boolean, not ${kindOf(raw)}` });
    return true;
  }
  const known = registry.plans.get(raw);
  if (known !== undefined) return known;

  let base = parentBase;
  const bad = (keyword: string, problem: string): void => {
    registry.problems.push({ document, pointer: `${pointer}/${pointerToken(keyword)}`, keyword, problem });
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
  const plan = blankPlan(base, document, pointer);
  registry.plans.set(raw, plan);
  const below = (value: unknown, ...keys: (string | number)[]): Node => readSchema(registry, value, base, document, `${pointer}${pointerText(keys)}`);

  for (const key of Object.keys(raw)) {
    const value = raw[key];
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
        if (names.length > 0 && names.every((name): name is string => typeof name === "string" && TYPES.has(name))) plan.type = names;
        else bad(key, "a type is one of null, boolean, object, array, number, string and integer, or an array of them");
        break;
      }
      case "enum":
        if (Array.isArray(value)) plan.enum = value;
        else bad(key, "an enum is an array");
        break;
      case "const":
        plan.hasConst = true;
        plan.const = value;
        break;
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
        const regex = typeof value === "string" ? regexOf(value) : undefined;
        if (regex === undefined) bad(key, "a pattern is the text of a regular expression");
        else plan.pattern = regex;
        break;
      }
      case "uniqueItems":
        if (typeof value === "boolean") plan.uniqueItems = value;
        else bad(key, "the value is a boolean");
        break;
      case "required":
        if (isNames(value)) plan.required = value;
        else bad(key, "the value is an array of texts");
        break;
      case "dependentRequired":
        if (isRecord(value) && Object.values(value).every(isNames)) plan.dependentRequired = Object.entries(value) as [string, string[]][];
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
        plan[key] = below(value, key);
        break;
      case "contentSchema":
        // An annotation: the checker reads the schema, so each problem of it shows, and applies it to no value.
        below(value, key);
        break;
      case "allOf":
      case "anyOf":
      case "oneOf":
      case "prefixItems":
        if (Array.isArray(value) && value.length > 0) plan[key] = value.map((item, index) => below(item, key, index));
        else bad(key, "the value is an array of one schema or more");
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
        const entries = Object.keys(value).map((name) => [name, below(value[name], key, name)] as const);
        if (key === "properties") plan.properties = new Map(entries);
        else if (key === "dependentSchemas") plan.dependentSchemas = entries;
        else if (key === "patternProperties") {
          const patterns: (readonly [RegExp, Node, string])[] = [];
          for (const [source, node] of entries) {
            const regex = regexOf(source);
            if (regex === undefined) bad(key, `the key ${JSON.stringify(source)} is not the text of a regular expression`);
            else patterns.push([regex, node, source]);
          }
          plan.patternProperties = patterns;
        }
        break;
      }
      default:
      // An annotation, or a keyword that draft 2020-12 does not have. The checker ignores it, as the specification tells.
    }
  }
  plan.tracks = plan.unevaluatedItems !== undefined || plan.unevaluatedProperties !== undefined;
  return plan;
}

// This function finds the schema of an address and a fragment. A fragment is empty, a JSON Pointer or the name of an anchor.
function findSchema(registry: Registry, address: string, fragment: string): Node | undefined {
  if (fragment !== "" && !fragment.startsWith("/")) return registry.anchors.get(`${address}#${fragment}`);
  if (!registry.roots.has(address)) return undefined;
  let current = registry.roots.get(address);
  // The base URI, the document and the JSON Pointer in the document of the last schema record on the way.
  let base = address;
  let document = address;
  let pointer = "";
  for (const token of fragment === "" ? [] : fragment.slice(1).split("/")) {
    const plan = isRecord(current) ? registry.plans.get(current) : undefined;
    if (plan !== undefined) [base, document, pointer] = [plan.base, plan.document, plan.pointer];
    const key = token.replaceAll("~1", "/").replaceAll("~0", "~");
    if (Array.isArray(current) && /^(?:0|[1-9]\d*)$/.test(key)) current = current[Number(key)] as unknown;
    else if (isRecord(current) && Object.hasOwn(current, key)) current = current[key];
    else return undefined;
    pointer += `/${token}`;
  }
  if (typeof current === "boolean") return current;
  if (!isRecord(current)) return undefined;
  // The target can be a record that no keyword of the specification holds, for example a value of `examples`. It is read now.
  return registry.plans.get(current) ?? readSchema(registry, current, base, document, pointer);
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
      if (registry.dynamics.get(`${address}#${fragment}`) === target) plan.dynamicName = fragment;
    }
  }
}

// The schemas that a plan applies to the same value. A loop of them never ends, because no step goes into the value.
function* samePlace(plan: Plan): Generator<Node | undefined> {
  yield plan.ref;
  yield plan.dynamicRef;
  yield* plan.allOf ?? [];
  yield* plan.anyOf ?? [];
  yield* plan.oneOf ?? [];
  yield plan.not;
  yield plan.if;
  yield plan.then;
  yield plan.else;
  for (const [, node] of plan.dependentSchemas ?? []) yield node;
}

// This function adds a problem for each loop of schemas on the same value, for example `{ "$ref": "#" }`.
function findLoops(registry: Registry): void {
  const open = new Set<Plan>();
  const closed = new Set<Plan>();
  const visit = (plan: Plan): void => {
    open.add(plan);
    for (const next of samePlace(plan)) {
      if (typeof next !== "object" || closed.has(next)) continue;
      if (!open.has(next)) visit(next);
      else registry.problems.push({ document: next.document, pointer: next.pointer, keyword: "$ref", problem: "the schema refers to itself with no step into the value, so a check never ends" });
    }
    open.delete(plan);
    closed.add(plan);
  };
  for (const plan of registry.plans.values()) if (!closed.has(plan)) visit(plan);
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
}

function fault(at: Trail, from: Step, keyword: string, ownStep: boolean, expected: string, found: ValueKind, key?: string): SchemaError {
  // The trail goes from the field up to the root, so the path is made in the reverse order. A missing field `key` is the last part.
  const path: (string | number)[] = key === undefined ? [] : [key];
  for (let trail = at; trail !== undefined; trail = trail.up) path.push(trail.key);
  path.reverse();
  let schemaPointer = ownStep ? `/${keyword}` : "";
  for (let step = from; step !== undefined; step = step.up) schemaPointer = `/${step.word}${step.key === undefined ? "" : `/${pointerToken(step.key)}`}${schemaPointer}`;
  return { path, expected, found, pointer: pointerText(path), keyword, schemaPointer };
}

// This function tells if two JSON values are equal. The order of the fields of a record does not count.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  }
  const keys = Object.keys(a);
  const [left, right] = [a as Fields, b as Fields];
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key]));
}

// This function tells if each item of an array is different from each other item.
function allDifferent(items: readonly unknown[]): boolean {
  const plain = new Set<unknown>();
  const deep: unknown[] = [];
  for (const item of items) {
    if (typeof item === "object" && item !== null) {
      if (deep.some((other) => sameValue(other, item))) return false;
      deep.push(item);
    } else {
      if (plain.has(item)) return false;
      plain.add(item);
    }
  }
  return true;
}

// This function gives the length of a text in Unicode code points. A surrogate pair is one code point.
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
// so 0.3 is a multiple of 0.1, and a large number does not overflow.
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

// This function gives the text of a value of the schema for an error, or `undefined` for a long text.
function shortText(value: unknown): string | undefined {
  const text = JSON.stringify(value) as string | undefined;
  return text !== undefined && text.length <= 60 ? text : undefined;
}

// This function tells if a schema accepts a value. With `errors`, it examines each keyword and adds one error for each
// bad field. With no `errors`, it stops at the first bad field. When the schema accepts the value, `seen` of the
// schema above gets the fields and the items that this schema examined.
function accepts(node: Node, value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, seen: Seen | undefined): boolean {
  if (typeof node === "boolean") {
    if (!node && errors !== undefined) errors.push(fault(at, from, from?.word ?? "false", false, "no value", kindOf(value)));
    return node;
  }
  const scope = run.scope;
  const entered = scope[scope.length - 1] !== node.base;
  if (entered) scope.push(node.base);
  const local: Seen | undefined = node.tracks || seen !== undefined ? blankSeen() : undefined;
  const valid = acceptsPlan(node, value, at, from, run, errors, local);
  if (entered) scope.pop();
  if (seen !== undefined && local !== undefined) {
    if (valid) addSeen(seen, local);
    // A schema that fails gives no annotations. Its fields go only to `tried`, which changes the errors and not the result.
    else if (errors !== undefined) addSeen((seen.tried ??= blankSeen()), local);
    if (errors !== undefined && local.tried !== undefined) addSeen((seen.tried ??= blankSeen()), local.tried);
  }
  return valid;
}

function acceptsPlan(plan: Plan, value: unknown, at: Trail, from: Step, run: Run, errors: SchemaError[] | undefined, local: Seen | undefined): boolean {
  let valid = true;
  // This function records one bad field. It gives `true` when the check stops at the first bad field.
  const refuse = (keyword: string, expected: string, key?: string): boolean => {
    valid = false;
    if (errors === undefined) return true;
    errors.push(fault(at, from, keyword, true, expected, key === undefined ? kindOf(value) : "undefined", key));
    return false;
  };
  // This function applies a schema of the plan to the value or to a part of it. It gives `true` when the check stops.
  const stop = (ok: boolean): boolean => {
    if (ok) return false;
    valid = false;
    return errors === undefined;
  };

  // This function applies the target of a reference. It gives `true` when the check stops. A target that the check is
  // already in, on the same value, is a loop: a `$dynamicRef` can make a loop that the read of the schema does not see,
  // and an object that holds itself makes a loop too. The loop is an error, not a check that never ends.
  const follow = (target: Node, word: "$ref" | "$dynamicRef"): boolean => {
    if (typeof target === "boolean") return stop(accepts(target, value, at, stepOf(from, word), run, errors, local));
    if (run.active.some((entry) => entry.plan === target && Object.is(entry.value, value))) return refuse(word, "a check that ends, but the schema and the value make a loop");
    run.active.push({ plan: target, value });
    const valid = accepts(target, value, at, stepOf(from, word), run, errors, local);
    run.active.pop();
    return stop(valid);
  };

  if (plan.ref !== undefined && follow(plan.ref, "$ref")) return false;
  if (plan.dynamicRef !== undefined) {
    let target = plan.dynamicRef;
    if (plan.dynamicName !== undefined) {
      // The target is the anchor of the outermost schema resource of the check that has the name.
      for (const base of run.scope) {
        const outer = run.dynamics.get(`${base}#${plan.dynamicName}`);
        if (outer !== undefined) {
          target = outer;
          break;
        }
      }
    }
    if (follow(target, "$dynamicRef")) return false;
  }

  if (plan.type !== undefined && !plan.type.some((type) => isType(type, value)) && refuse("type", plan.type.join(" or "))) return false;
  if (plan.enum !== undefined && !plan.enum.some((item) => sameValue(item, value))) {
    const list = shortText(plan.enum);
    if (refuse("enum", list === undefined ? `one of the ${plan.enum.length} values of the schema` : `one of ${list.slice(1, -1)}`)) return false;
  }
  if (plan.hasConst && !sameValue(plan.const, value) && refuse("const", shortText(plan.const) ?? "the constant of the schema")) return false;

  if (typeof value === "string") {
    if (plan.minLength !== undefined && value.length < plan.minLength * 2 && codePoints(value) < plan.minLength) {
      if (refuse("minLength", `a text of ${plan.minLength} characters or more`)) return false;
    }
    if (plan.maxLength !== undefined && value.length > plan.maxLength && codePoints(value) > plan.maxLength) {
      if (refuse("maxLength", `a text of ${plan.maxLength} characters or fewer`)) return false;
    }
    if (plan.pattern !== undefined && !plan.pattern.test(value) && refuse("pattern", `a text that matches ${plan.pattern.source}`)) return false;
  } else if (typeof value === "number" && Number.isFinite(value)) {
    if (plan.minimum !== undefined && value < plan.minimum && refuse("minimum", `a number of ${plan.minimum} or more`)) return false;
    if (plan.maximum !== undefined && value > plan.maximum && refuse("maximum", `a number of ${plan.maximum} or less`)) return false;
    if (plan.exclusiveMinimum !== undefined && value <= plan.exclusiveMinimum && refuse("exclusiveMinimum", `a number more than ${plan.exclusiveMinimum}`)) return false;
    if (plan.exclusiveMaximum !== undefined && value >= plan.exclusiveMaximum && refuse("exclusiveMaximum", `a number less than ${plan.exclusiveMaximum}`)) return false;
    if (plan.multipleOf !== undefined && !isMultiple(value, plan.multipleOf) && refuse("multipleOf", `a multiple of ${plan.multipleOf}`)) return false;
  } else if (Array.isArray(value)) {
    const items: readonly unknown[] = value;
    if (plan.minItems !== undefined && items.length < plan.minItems && refuse("minItems", `${plan.minItems} items or more`)) return false;
    if (plan.maxItems !== undefined && items.length > plan.maxItems && refuse("maxItems", `${plan.maxItems} items or fewer`)) return false;
    if (plan.uniqueItems && !allDifferent(items) && refuse("uniqueItems", "items that are all different")) return false;
    const first = plan.prefixItems === undefined ? 0 : Math.min(plan.prefixItems.length, items.length);
    for (let index = 0; index < first; index++) {
      const node = (plan.prefixItems as readonly Node[])[index] as Node;
      if (stop(accepts(node, items[index], { up: at, key: index }, stepOf(from, "prefixItems", index), run, errors, undefined))) return false;
    }
    if (local !== undefined) local.count = Math.max(local.count, first);
    if (plan.items !== undefined) {
      for (let index = plan.prefixItems?.length ?? 0; index < items.length; index++) {
        if (stop(accepts(plan.items, items[index], { up: at, key: index }, stepOf(from, "items"), run, errors, undefined))) return false;
      }
      if (local !== undefined) local.all = true;
    }
    if (plan.contains !== undefined) {
      let count = 0;
      for (let index = 0; index < items.length; index++) {
        if (!accepts(plan.contains, items[index], undefined, undefined, run, undefined, undefined)) continue;
        count++;
        if (local !== undefined) (local.keys ??= new Set()).add(index);
      }
      const least = plan.minContains ?? 1;
      if (count < least && refuse(plan.minContains === undefined ? "contains" : "minContains", `${least} items or more that the schema of contains accepts`)) return false;
      if (plan.maxContains !== undefined && count > plan.maxContains && refuse("maxContains", `${plan.maxContains} items or fewer that the schema of contains accepts`)) return false;
    }
  } else if (isRecord(value)) {
    const keys = Object.keys(value);
    if (plan.minProperties !== undefined && keys.length < plan.minProperties && refuse("minProperties", `${plan.minProperties} fields or more`)) return false;
    if (plan.maxProperties !== undefined && keys.length > plan.maxProperties && refuse("maxProperties", `${plan.maxProperties} fields or fewer`)) return false;
    if (plan.required !== undefined) {
      for (const name of plan.required) if (!Object.hasOwn(value, name) && refuse("required", "a value", name)) return false;
    }
    if (plan.dependentRequired !== undefined) {
      for (const [key, names] of plan.dependentRequired) {
        if (!Object.hasOwn(value, key)) continue;
        for (const name of names) if (!Object.hasOwn(value, name) && refuse("dependentRequired", `a value, because the field ${key} is present`, name)) return false;
      }
    }
    if (plan.propertyNames !== undefined) {
      for (const key of keys) if (stop(accepts(plan.propertyNames, key, { up: at, key }, stepOf(from, "propertyNames"), run, errors, undefined))) return false;
    }
    if (plan.properties !== undefined || plan.patternProperties !== undefined || plan.additionalProperties !== undefined) {
      for (const key of keys) {
        let named = false;
        const property = plan.properties?.get(key);
        if (property !== undefined) {
          named = true;
          if (stop(accepts(property, value[key], { up: at, key }, stepOf(from, "properties", key), run, errors, undefined))) return false;
        }
        if (plan.patternProperties !== undefined) {
          for (const [regex, node, source] of plan.patternProperties) {
            if (!regex.test(key)) continue;
            named = true;
            if (stop(accepts(node, value[key], { up: at, key }, stepOf(from, "patternProperties", source), run, errors, undefined))) return false;
          }
        }
        if (named) {
          if (local !== undefined) (local.keys ??= new Set()).add(key);
        } else if (plan.additionalProperties !== undefined) {
          if (stop(accepts(plan.additionalProperties, value[key], { up: at, key }, stepOf(from, "additionalProperties"), run, errors, undefined))) return false;
        }
      }
      if (plan.additionalProperties !== undefined && local !== undefined) local.all = true;
    }
    if (plan.dependentSchemas !== undefined) {
      for (const [key, node] of plan.dependentSchemas) {
        if (Object.hasOwn(value, key) && stop(accepts(node, value, at, stepOf(from, "dependentSchemas", key), run, errors, local))) return false;
      }
    }
  }

  if (plan.allOf !== undefined) {
    for (let index = 0; index < plan.allOf.length; index++) {
      if (stop(accepts(plan.allOf[index] as Node, value, at, stepOf(from, "allOf", index), run, errors, local))) return false;
    }
  }
  if (plan.anyOf !== undefined) {
    // The errors of the schemas show only when no schema accepts the value.
    const branch: SchemaError[] | undefined = errors === undefined ? undefined : [];
    let any = false;
    for (let index = 0; index < plan.anyOf.length; index++) {
      if (!accepts(plan.anyOf[index] as Node, value, at, stepOf(from, "anyOf", index), run, branch, local)) continue;
      any = true;
      // With no annotations to collect, the first schema that accepts the value ends the keyword.
      if (local === undefined) break;
    }
    if (!any) {
      if (refuse("anyOf", "a value that a schema of anyOf accepts")) return false;
      errors?.splice(errors.length - 1, 0, ...(branch ?? []));
    }
  }
  if (plan.oneOf !== undefined) {
    const branch: SchemaError[] | undefined = errors === undefined ? undefined : [];
    let count = 0;
    for (let index = 0; index < plan.oneOf.length && count < 2; index++) {
      if (accepts(plan.oneOf[index] as Node, value, at, stepOf(from, "oneOf", index), run, branch, local)) count++;
    }
    if (count !== 1) {
      if (refuse("oneOf", count === 0 ? "a value that one schema of oneOf accepts" : "a value that only one schema of oneOf accepts")) return false;
      if (count === 0) errors?.splice(errors.length - 1, 0, ...(branch ?? []));
    }
  }
  if (plan.not !== undefined && accepts(plan.not, value, undefined, undefined, run, undefined, undefined) && refuse("not", "a value that the schema of not refuses")) return false;
  if (plan.if !== undefined) {
    const word = accepts(plan.if, value, undefined, undefined, run, undefined, local) ? "then" : "else";
    const node = plan[word];
    if (node !== undefined && stop(accepts(node, value, at, stepOf(from, word), run, errors, local))) return false;
  }

  // These two keywords come last: they read what each other keyword of the record examined. When the record already
  // fails, the fields of the schemas that failed also count, so the errors do not repeat a bad field.
  const tried = valid ? undefined : local?.tried;
  if (local !== undefined && plan.unevaluatedItems !== undefined && Array.isArray(value)) {
    for (let index = local.all || tried?.all === true ? value.length : Math.max(local.count, tried?.count ?? 0); index < value.length; index++) {
      if (local.keys?.has(index) === true || tried?.keys?.has(index) === true) continue;
      if (stop(accepts(plan.unevaluatedItems, value[index], { up: at, key: index }, stepOf(from, "unevaluatedItems"), run, errors, undefined))) return false;
    }
    local.all = true;
  }
  if (local !== undefined && plan.unevaluatedProperties !== undefined && isRecord(value)) {
    if (!local.all && tried?.all !== true) {
      for (const key of Object.keys(value)) {
        if (local.keys?.has(key) === true || tried?.keys?.has(key) === true) continue;
        if (stop(accepts(plan.unevaluatedProperties, value[key], { up: at, key }, stepOf(from, "unevaluatedProperties"), run, errors, undefined))) return false;
      }
    }
    local.all = true;
  }
  return valid;
}

/**
 * This function reads a schema of draft 2020-12 and gives its checker. A schema with a problem gives each problem, and
 * no checker. Do not change the schema after the call.
 *
 * The checker reads only the own fields of a record, so a key, for example `__proto__` or `constructor`, is a usual key. A
 * missing field has the error of `required` at its own path, and its found kind is `undefined`. A value that JSON does
 * not have, for example `undefined` or `NaN`, has no type: each `type` refuses it.
 *
 * The checker does these operations in a different way from a usual library:
 *
 * - It makes no code from a text at run time. It reads the schema into a plan of data.
 * - `multipleOf` is exact on the decimal text of each number. Thus 0.3 is a multiple of 0.1.
 * - `minLength` and `maxLength` count Unicode code points.
 * - A `$ref` has its target in the schema or in the option `schemas`. The checker does not fetch a document.
 * - `format` and the content keywords are annotations: they refuse no value.
 *
 * @param schema - The schema: a record of keywords or a boolean. A `$schema` names draft 2020-12, or is absent.
 * @param options - More schema documents for the references.
 */
export function schemaChecker<T = unknown>(schema: unknown, options: SchemaOptions = {}): Result<SchemaChecker<T>, readonly SchemaProblem[]> {
  const registry: Registry = { plans: new Map(), roots: new Map(), anchors: new Map(), dynamics: new Map(), references: [], problems: [] };
  registry.roots.set("", schema);
  const root = readSchema(registry, schema, "", "", "");
  for (const [address, document] of Object.entries(options.schemas ?? {})) {
    const [uri] = splitFragment(address);
    if (registry.roots.has(uri) && registry.roots.get(uri) !== document) registry.problems.push({ document: address, pointer: "", keyword: "$id", problem: `two schemas have the address ${uri}` });
    else {
      registry.roots.set(uri, document);
      readSchema(registry, document, uri, address, "");
    }
  }
  linkReferences(registry);
  if (registry.problems.length === 0) findLoops(registry);
  if (registry.problems.length > 0) return err(registry.problems);
  const dynamics = registry.dynamics;
  return ok((value) => {
    const errors: SchemaError[] = [];
    return accepts(root, value, undefined, undefined, { scope: [], dynamics, active: [] }, errors, undefined) ? ok(value as T) : err(errors);
  });
}

/**
 * This function makes a decoder of the entry `/read` from a checker. The decoder gives the first error of the checker
 * as a `DecodeError`. Thus the checker goes where a decoder goes, for example in the shape of `decodeFields`.
 */
export function schemaDecoder<T>(checker: SchemaChecker<T>): Decoder<T> {
  return (value) => {
    const result = checker(value);
    if (result.tag === "ok") return result;
    const [first] = result.error;
    return err({ path: first?.path ?? [], expected: first?.expected ?? "a value that the schema accepts", found: first?.found ?? kindOf(value) });
  };
}

/**
 * This function checks one value against a schema of draft 2020-12, in one call. Its parameters and its result are data,
 * so a remote caller can use it. It reads the schema at each call: for many values, make one checker with
 * `schemaChecker`.
 *
 * @param schema - The schema: a record of keywords or a boolean, as for `schemaChecker`.
 * @param value - The value to check. The result holds the same value, with no copy.
 * @param options - The documents that a `$ref` refers to.
 * @returns The value, or the reason of the refusal: each problem of the schema, or each error of the value.
 */
export function checkSchema(schema: unknown, value: unknown, options: SchemaOptions = {}): Result<unknown, SchemaRefusal> {
  const checker = schemaChecker(schema, options);
  if (checker.tag === "err") return err({ tag: "schema", problems: checker.error });
  const result = checker.value(value);
  return result.tag === "ok" ? result : err({ tag: "value", errors: result.error });
}
