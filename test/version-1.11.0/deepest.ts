// This program finds the deepest input that version 1.11.0 accepts for each kind of level, and gives it to the build of
// dist/. It writes the names of the cases that the build refuses, as JSON. Start it with the flags of FLAGS in the test:
// with the interpreter only, a frame of the stack always has the same size, so each run finds the same depth.
type Read = typeof import("../../src/schema.ts").schemaChecker;
type Wrap = (value: unknown) => unknown;
type Input = (levels: number) => readonly [schema: unknown, value: unknown];

const readerOf = async (file: string): Promise<Read> => ((await import(new URL(file, import.meta.url).href)) as { readonly schemaChecker: Read }).schemaChecker;
const [last, present] = [await readerOf("./schema.js"), await readerOf("../../dist/schema.js")];

const list: Wrap = (value) => [value];
const field: Wrap = (value) => ({ a: value });
const nested = (levels: number, end: unknown, wrap: Wrap): unknown => {
  let value = end;
  for (let level = 1; level < levels; level++) value = wrap(value);
  return value;
};
const lists = (schema: unknown): Input => (levels) => [schema, nested(levels, [], list)];
const records = (schema: unknown): Input => (levels) => [schema, nested(levels, {}, field)];
const schemas = (wrap: Wrap): Input => (levels) => [nested(levels, true, wrap), 1];
const again = { $ref: "#" };

const CASES: Readonly<Record<string, Input>> = {
  items: lists({ type: "array", items: again }),
  prefixItems: lists({ prefixItems: [again] }),
  contains: lists({ anyOf: [{ maxItems: 0 }, { contains: again }] }),
  unevaluatedItems: lists({ unevaluatedItems: again }),
  properties: records({ properties: { a: again } }),
  patternProperties: records({ patternProperties: { a: again } }),
  additionalProperties: records({ additionalProperties: again }),
  unevaluatedProperties: records({ unevaluatedProperties: again }),
  dependentSchemas: records({ dependentSchemas: { a: { properties: { a: again } } } }),
  $dynamicRef: lists({ $dynamicAnchor: "x", items: { $dynamicRef: "#x" } }),
  allOf: lists({ allOf: [{ items: again }] }),
  anyOf: lists({ anyOf: [{ type: "null" }, { items: again }] }),
  oneOf: lists({ oneOf: [{ type: "null" }, { type: "array", items: again }] }),
  then: lists({ if: { type: "array" }, then: { items: again } }),
  not: schemas((schema) => ({ not: { not: schema } })),
  $ref: (levels) => [{ $ref: "#/$defs/a1", $defs: Object.fromEntries(Array.from({ length: levels }, (_, index) => [`a${index + 1}`, index + 1 === levels ? true : { $ref: `#/$defs/a${index + 2}` }])) }, 1],
  "the read of items": schemas((schema) => ({ items: schema })),
  "the read of properties": schemas((schema) => ({ properties: { a: schema } })),
  "the read of $defs": schemas((schema) => ({ $defs: { a: schema } })),
  "const with lists": (levels) => [{ const: nested(levels, [], list) }, nested(levels, [], list)],
  "enum with records": (levels) => [{ enum: [nested(levels, {}, field)] }, nested(levels, {}, field)],
  uniqueItems: (levels) => [{ uniqueItems: true }, [nested(levels, [], list), nested(levels + 1, [], list)]],
};

function accepts(schemaChecker: Read, [schema, value]: ReturnType<Input>): boolean {
  try {
    const checker = schemaChecker(schema);
    return checker.tag === "ok" && checker.value(value).tag === "ok";
  } catch {
    return false;
  }
}

const depths: Record<string, { readonly levels: number; readonly accepted: boolean }> = {};
for (const [name, input] of Object.entries(CASES)) {
  let [low, high] = [1, 20_000];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (accepts(last, input(middle))) low = middle;
    else high = middle;
  }
  depths[name] = { levels: low, accepted: accepts(present, input(low)) };
}
process.stdout.write(JSON.stringify(depths));
