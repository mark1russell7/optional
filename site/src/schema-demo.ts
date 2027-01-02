// The logic of the page schema/: the examples, the check of two JSON texts and the self-check. It has no DOM, so a
// test examines it in Node.
import { isErr, tryCatch, type Result } from "@mark1russell7/optional";
import { schemaChecker, type SchemaError, type SchemaProblem } from "@mark1russell7/optional/schema";

/** One example of the page: a schema and a value. */
export interface Preset {
  readonly id: string;
  readonly label: string;
  readonly schema: unknown;
  readonly value: unknown;
}

const ORDER = {
  type: "object",
  required: ["id", "lines"],
  properties: {
    id: { type: "string", pattern: "^[A-Z]{2}-\\d+$" },
    lines: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["sku", "count"],
        properties: { sku: { type: "string" }, count: { type: "integer", minimum: 1 }, price: { type: "number", multipleOf: 0.01 } },
        additionalProperties: false,
      },
    },
  },
};

const STRICT_TREE = {
  $id: "https://example.com/strict-tree",
  $dynamicAnchor: "node",
  $ref: "tree",
  unevaluatedProperties: false,
  $defs: {
    tree: {
      $id: "tree",
      $dynamicAnchor: "node",
      type: "object",
      properties: { data: true, children: { type: "array", items: { $dynamicRef: "#node" } } },
    },
  },
};

/** The examples of the page. The first example is the start value of the page. */
export const PRESETS: readonly Preset[] = [
  {
    id: "bad-order",
    label: "An order with three bad fields",
    schema: ORDER,
    value: { id: "AB-17", lines: [{ sku: "tea", count: 0 }, { sku: "cup", count: 2, price: 3.333 }, { count: 1 }] },
  },
  { id: "good-order", label: "A good order", schema: ORDER, value: { id: "AB-17", lines: [{ sku: "tea", count: 1, price: 4.2 }] } },
  { id: "tree", label: "A strict tree ($dynamicRef)", schema: STRICT_TREE, value: { data: 1, children: [{ data: 2, children: [] }, { daat: 3 }] } },
];

/** The result of a check of two JSON texts. */
export type Outcome =
  | { readonly kind: "json"; readonly field: "schema" | "value"; readonly message: string }
  | { readonly kind: "problems"; readonly problems: readonly SchemaProblem[] }
  | { readonly kind: "ok" }
  | { readonly kind: "errors"; readonly errors: readonly SchemaError[] };

/** This function reads a JSON text. The error is the message of the parser. */
const parse = (text: string): Result<unknown, string> => tryCatch(() => JSON.parse(text) as unknown, (reason) => (reason instanceof Error ? reason.message : String(reason)));

/** This function checks the JSON text of a value against the JSON text of a schema. */
export function outcomeOf(schemaText: string, valueText: string): Outcome {
  const schema = parse(schemaText);
  if (isErr(schema)) return { kind: "json", field: "schema", message: schema.error };
  const value = parse(valueText);
  if (isErr(value)) return { kind: "json", field: "value", message: value.error };
  const checker = schemaChecker(schema.value);
  if (checker.tag === "err") return { kind: "problems", problems: checker.error };
  const result = checker.value(value.value);
  return result.tag === "ok" ? { kind: "ok" } : { kind: "errors", errors: result.error };
}

/** One case of the self-check: a preset and the JSON Pointer and the keyword of each error that it must give. */
interface SelfCase {
  readonly preset: string;
  readonly errors: readonly string[];
}

const SELF_CASES: readonly SelfCase[] = [
  { preset: "bad-order", errors: ["/lines/0/count minimum", "/lines/1/price multipleOf", "/lines/2/sku required"] },
  { preset: "good-order", errors: [] },
  { preset: "tree", errors: ["/children/1/daat unevaluatedProperties"] },
];

/** The result of one case of the self-check. */
export interface SelfResult {
  readonly name: string;
  readonly ok: boolean;
  readonly found: string;
}

/** This function starts the checker on each preset of the self-check, and compares each error with the expected error. */
export function selfCheck(): readonly SelfResult[] {
  return SELF_CASES.map(({ preset, errors }) => {
    const example = PRESETS.find((entry) => entry.id === preset);
    const outcome = example === undefined ? undefined : outcomeOf(JSON.stringify(example.schema), JSON.stringify(example.value));
    const found = outcome === undefined ? ["no preset"] : outcome.kind === "ok" ? [] : outcome.kind === "errors" ? outcome.errors.map((e) => `${e.pointer} ${e.keyword}`) : [outcome.kind];
    return { name: example?.label ?? preset, ok: found.join("\n") === errors.join("\n"), found: found.length === 0 ? "no error" : found.join(", ") };
  });
}
