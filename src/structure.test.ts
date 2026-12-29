import { deriveSeed, random, seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as api from "./index.ts";
import * as entry from "./structure.ts";
import type { Carrier, Draw, Semigroup } from "./structure.ts";

const { none, some } = api;
const { NUMBER_MAX, OPTIONAL_NUMBER_MAX, OPTIONAL_NUMBERS, OPTIONAL_TEXT_JOIN, optionalMonoid, TEXT_JOIN, TYPES, WHOLE_NUMBERS } = entry;

/** A structure of any level. The laws read the fields of the level by name. */
type Any = any;

/** One law: the draw of its values, and its check on them. */
interface Law {
  readonly draw: (s: Any, r: Draw) => readonly Any[];
  readonly holds: (s: Any, values: readonly Any[]) => boolean;
}

const members =
  (count: number) =>
  (s: Any, r: Draw): readonly Any[] =>
    Array.from({ length: count }, () => s.carrier.sample(r));
const same = (s: Any, a: Any, b: Any): boolean => s.carrier.equals(a, b);
const throughJson = (json: Any): Any => JSON.parse(JSON.stringify(json));

/** The laws by name. This package cannot import `@mark1russell7/structures`, so the claims of its entry have their tests here. */
const LAWS: Readonly<Record<string, Law>> = {
  closed: { draw: members(2), holds: (s, [a, b]) => s.carrier.contains(s.op.apply(a, b)) },
  associative: { draw: members(3), holds: (s, [a, b, c]) => same(s, s.op.apply(s.op.apply(a, b), c), s.op.apply(a, s.op.apply(b, c))) },
  commutative: { draw: members(2), holds: (s, [a, b]) => same(s, s.op.apply(a, b), s.op.apply(b, a)) },
  idempotent: { draw: members(1), holds: (s, [a]) => same(s, s.op.apply(a, a), a) },
  leftIdentity: { draw: members(1), holds: (s, [a]) => same(s, s.op.apply(s.identity.value, a), a) },
  rightIdentity: { draw: members(1), holds: (s, [a]) => same(s, s.op.apply(a, s.identity.value), a) },
  mapIdentity: { draw: members(1), holds: (s, [c]) => same(s, s.map.apply(c, (a: Any) => a), c) },
  mapComposition: {
    draw: (s, r) => [s.carrier.sample(r), r.pick(s.functions), r.pick(s.functions)],
    holds: (s, [c, f, g]) => same(s, s.map.apply(s.map.apply(c, f.apply), g.apply), s.map.apply(c, (a: Any) => g.apply(f.apply(a)))),
  },
  unitLeft: {
    draw: (s, r) => [s.element.sample(r), r.pick(s.arrows)],
    holds: (s, [a, k]) => same(s, s.flatMap.apply(s.of.apply(a), k.apply), k.apply(a)),
  },
  unitRight: { draw: members(1), holds: (s, [c]) => same(s, s.flatMap.apply(c, s.of.apply), c) },
  flatMapAssociative: {
    draw: (s, r) => [s.carrier.sample(r), r.pick(s.arrows), r.pick(s.arrows)],
    holds: (s, [c, k, h]) => {
      const bind = s.flatMap.apply;
      return same(s, bind(bind(c, k.apply), h.apply), bind(c, (a: Any) => bind(k.apply(a), h.apply)));
    },
  },
  mapAgrees: {
    draw: (s, r) => [s.carrier.sample(r), r.pick(s.functions)],
    holds: (s, [c, f]) => same(s, s.map.apply(c, f.apply), s.flatMap.apply(c, (a: Any) => s.of.apply(f.apply(a)))),
  },
  encodesToJson: {
    draw: members(1),
    holds: (s, [a]) => {
      const json = s.encode.apply(a);
      expect(throughJson(json)).toStrictEqual(json);
      return true;
    },
  },
  decodesBack: {
    draw: members(1),
    holds: (s, [a]) => {
      const back = s.decode.apply(throughJson(s.encode.apply(a)));
      return back.tag === "ok" && same(s, back.value, a);
    },
  },
  refusesForeign: { draw: (s, r) => [r.pick(s.foreign)], holds: (s, [x]) => s.decode.apply(x).tag === "err" },
  mapClosed: { draw: members(1), holds: (s, [a]) => s.target.carrier.contains(s.map.apply(a)) },
  keepsOperations: {
    draw: members(2),
    holds: (s, [a, b]) => same(s.target, s.map.apply(s.source.op.apply(a, b)), s.target.op.apply(s.map.apply(a), s.map.apply(b))),
  },
  keepsIdentities: { draw: () => [], holds: (s) => same(s.target, s.map.apply(s.source.identity.value), s.target.identity.value) },
  injective: {
    draw: members(1),
    holds: (s, [a]) => {
      const back = s.back.apply(s.map.apply(a));
      return back !== undefined && same(s, back, a);
    },
  },
};

const lawOf = (name: string): Law => {
  const law = LAWS[name];
  if (law === undefined) throw new Error(`no test of the law ${name}`);
  return law;
};

const RUNS = 300;

const seeds = fc.integer({ min: 0, max: 2 ** 31 - 1 });

/** This function tests a law on seeded random values. The seed of the run comes from the names of the structure and of the law. */
const failsOn = async (s: Any, name: string): Promise<boolean> => {
  const law = lawOf(name);
  const property = fc.property(seeds, (seed) => law.holds(s, law.draw(s, random(seed))));
  const run = await fc.check(property, { seed: deriveSeed(seedOf("optional/structure"), `${s.name}/${name}`) | 0, numRuns: RUNS });
  return run.failed;
};

/** This function gives two different members of a domain. */
const twoOf = (carrier: Carrier<Any>): readonly [Any, Any] => {
  const r = random("optional/structure/two");
  const x = carrier.sample(r);
  let y = carrier.sample(r);
  while (carrier.equals(x, y)) y = carrier.sample(r);
  return [x, y];
};

/** The operation that gives a different member for each member. It is not associative, and it does not keep a value. */
const other = (carrier: Carrier<Any>) => {
  const [x, y] = twoOf(carrier);
  return (a: Any): Any => (carrier.equals(a, x) ? y : x);
};

const change = (s: Any, field: string, apply: Any): Any => ({ ...s, [field]: { ...s[field], apply } });
const LOST = { tag: "lost" };

/** One wrong operation for each law. */
const FAULTS: Readonly<Record<string, (s: Any) => Any>> = {
  closed: (s) => change(s, "op", () => LOST),
  associative: (s) => change(s, "op", other(s.carrier)),
  commutative: (s) => change(s, "op", (a: Any) => a),
  idempotent: (s) => change(s, "op", other(s.carrier)),
  leftIdentity: (s) => change(s, "op", (a: Any) => a),
  rightIdentity: (s) => change(s, "op", (_: Any, b: Any) => b),
  mapIdentity: (s) => change(s, "map", other(s.carrier)),
  mapComposition: (s) => change(s, "map", (c: Any, f: Any) => s.map.apply(s.map.apply(c, f), f)),
  unitLeft: (s) => change(s, "of", () => twoOf(s.carrier)[0]),
  unitRight: (s) => change(s, "flatMap", other(s.carrier)),
  flatMapAssociative: (s) => change(s, "flatMap", other(s.carrier)),
  mapAgrees: (s) => change(s, "map", (c: Any) => c),
  encodesToJson: (s) => change(s, "encode", () => new Date(0)),
  decodesBack: (s) => change(s, "encode", () => s.encode.apply(twoOf(s.carrier)[0])),
  refusesForeign: (s) => change(s, "decode", () => api.ok(twoOf(s.carrier)[0])),
  mapClosed: (s) => change(s, "map", () => LOST),
  keepsOperations: (s) => ({ ...s, target: change(s.target, "op", () => none) }),
  injective: (s) => change(s, "map", () => s.map.apply(twoOf(s.carrier)[0])),
};

const parts: readonly Any[] = [
  NUMBER_MAX,
  TEXT_JOIN,
  entry.WHOLE_NUMBER_JSON,
  entry.TEXT_JSON,
  ...TYPES.flatMap((type) => [...type.codecs, ...type.structures, ...type.maps]),
];
const claims = parts.flatMap((s) => Object.keys(s.claims).map((law) => ({ structure: s.name as string, level: s.level as string, law, s })));

describe("the claims of the entry", () => {
  it.each(claims)("$structure ($level): $law holds, and it fails for a wrong operation", async ({ s, law }) => {
    expect(await failsOn(s, law)).toBe(false);
    const fault = FAULTS[law];
    if (fault === undefined) throw new Error(`no wrong operation for the law ${law}`);
    expect(await failsOn(fault(s), law)).toBe(true);
  });

  it("each wrong operation has a claim that it breaks", () => {
    expect([...new Set(claims.map(({ law }) => law))].sort()).toEqual(Object.keys(FAULTS).sort());
  });

  it("each refuted law fails at its values, and no part claims it", () => {
    const refuted = parts.flatMap((s) => (s.refuted ?? []).map((r: Any) => ({ s, ...r })));
    expect(refuted.map(({ s, law }) => `${s.name}: ${law}`)).toEqual([
      "texts (join): commutative",
      "texts (join): idempotent",
      "optional texts (join): commutative",
      "optional texts (join): idempotent",
      "texts → optional texts: keepsIdentities",
    ]);
    for (const { s, law, arguments: values } of refuted) {
      expect(lawOf(law).holds(s, values)).toBe(false);
      expect(s.claims).not.toHaveProperty(law);
    }
  });
});

describe("the domains", () => {
  const domains: readonly Carrier<Any>[] = [WHOLE_NUMBERS, entry.TEXTS, ...TYPES.map((type) => type.domain)];

  it.each(domains)("$name: each sample is a member, and the text tells two members apart", async (domain) => {
    const member = seeds.map((seed) => domain.sample(random(seed)));
    await fc.assert(
      fc.property(member, member, (a, b) => {
        expect(domain.contains(a)).toBe(true);
        expect(domain.equals(a, a)).toBe(true);
        expect(domain.equals(a, b)).toBe(domain.show(a) === domain.show(b));
      }),
      { seed: 7, numRuns: RUNS },
    );
  });

  it("the samples have each case", () => {
    const tagsOf = (domain: Carrier<Any>): readonly string[] =>
      [...new Set(Array.from({ length: 100 }, (_, seed) => domain.sample(random(seed)).tag as string))].sort();
    expect(TYPES.map((type) => tagsOf(type.domain))).toEqual([
      ["none", "some"],
      ["none", "some"],
      ["err", "ok"],
      ["invalid", "valid"],
    ]);
  });

  it("two validations with different counts of errors are different", () => {
    const { equals } = entry.TEXT_VALIDATIONS;
    expect(equals(api.invalid("a"), api.invalid("a", "b"))).toBe(false);
    expect(equals(api.invalid("a", "b"), api.invalid("a"))).toBe(false);
    expect(equals(api.invalid("a", "b"), api.invalid("a", "c"))).toBe(false);
    expect(equals(api.invalid("a", "b"), api.invalid("a", "b"))).toBe(true);
  });

  it("a value that is near a member is not a member", () => {
    const near: readonly (readonly [Carrier<Any>, readonly Any[]])[] = [
      [WHOLE_NUMBERS, [-0, 1.5, 2 ** 53, Number.NaN]],
      [OPTIONAL_NUMBERS, [some(1.5), LOST]],
      [entry.NUMBER_RESULTS, [api.ok(1.5), api.err(1), LOST]],
      [entry.TEXT_VALIDATIONS, [api.valid(1), api.invalid<Any>("a", 1), { tag: "invalid", errors: [] }, { tag: "lost", errors: ["a"] }]],
    ];
    for (const [domain, values] of near) {
      for (const value of values) expect(domain.contains(value), `${domain.name}: ${JSON.stringify(value)}`).toBe(false);
    }
  });
});

/** The keys whose value is a text for a person. */
const TEXT_KEYS = new Set(["name", "symbol", "description"]);

/** This function gives the path and the value of each text in the data of the entry. */
function textsOf(value: unknown, path: string): [path: string, text: unknown][] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]: [string, unknown]): [string, unknown][] =>
    TEXT_KEYS.has(key) ? [[`${path}.${key}`, item]] : textsOf(item, `${path}.${key}`),
  );
}

describe("the texts of the entry", () => {
  it("each name, symbol and description has a text", () => {
    const texts = textsOf(TYPES, "TYPES");
    expect(texts.length).toBeGreaterThan(100);
    expect(texts.filter(([, text]) => typeof text !== "string" || text.trim() === "")).toEqual([]);
  });

  it("each part has its own name", () => {
    const names = TYPES.flatMap((type) => [...type.codecs, ...type.structures, ...type.maps].map((part) => `${part.level}: ${part.name}`));
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("the monoid of the optional values of a semigroup", () => {
  it("gives the larger number, and the absent value changes nothing", () => {
    const { op, identity } = OPTIONAL_NUMBER_MAX;
    expect(op.apply(some(3), some(-5))).toEqual(some(3));
    expect(op.apply(none, some(-5))).toEqual(some(-5));
    expect(op.apply(some(3), none)).toEqual(some(3));
    expect(identity.value).toBe(none);
    expect([some(3), none, some(9)].reduce<api.Optional<number>>(op.apply, none)).toEqual(some(9));
    expect(([] as api.Optional<number>[]).reduce(op.apply, identity.value)).toBe(none);
  });

  it("joins two texts, and the present empty text is not the identity", () => {
    const { op, identity } = OPTIONAL_TEXT_JOIN;
    expect(op.apply(some("a"), some("b"))).toEqual(some("ab"));
    expect(op.apply(none, some("b"))).toEqual(some("b"));
    expect(op.apply(some(""), identity.value)).toEqual(some(""));
  });

  it("claims only the laws that an optional keeps", () => {
    const base = ["associative", "closed", "leftIdentity", "rightIdentity"];
    expect(Object.keys(OPTIONAL_NUMBER_MAX.claims).sort()).toEqual([...base, "commutative", "idempotent"].sort());
    expect(Object.keys(OPTIONAL_TEXT_JOIN.claims).sort()).toEqual(base);
    // A group has an inverse for each value. The optional values of a group do not have it.
    const claimed = { closed: true, associative: true, commutative: true, leftInverse: true } as const;
    const sum: Semigroup<number> = {
      level: "group",
      name: "whole numbers (+)",
      carrier: WHOLE_NUMBERS,
      op: { name: "add", symbol: "+", arity: 2, apply: (a, b) => a + b },
      claims: claimed,
    };
    expect(Object.keys(optionalMonoid(sum).claims).sort()).toEqual([...base, "commutative"].sort());
  });
});

describe("the codecs", () => {
  it("write the value itself", () => {
    const { NUMBER_RESULT_JSON, OPTIONAL_NUMBER_JSON, TEXT_VALIDATION_JSON } = entry;
    expect(OPTIONAL_NUMBER_JSON.encode.apply(some(4))).toEqual({ tag: "some", value: 4 });
    expect(OPTIONAL_NUMBER_JSON.encode.apply(none)).toEqual({ tag: "none" });
    expect(NUMBER_RESULT_JSON.encode.apply(api.err("no"))).toEqual({ tag: "err", error: "no" });
    expect(TEXT_VALIDATION_JSON.encode.apply(api.invalid("a", "b"))).toEqual({ tag: "invalid", errors: ["a", "b"] });
    expect(TEXT_VALIDATION_JSON.decode.apply({ tag: "invalid", errors: ["a", 1, 2] })).toEqual(api.err("a text is a string, a text is a string"));
  });

  it("each foreign value is refused, with a reason", () => {
    for (const codec of parts.filter((s) => s.level === "codec")) {
      for (const value of codec.foreign) {
        const refused = codec.decode.apply(value);
        expect(refused.tag, `${codec.name}: ${JSON.stringify(value)}`).toBe("err");
        expect(refused.error).not.toBe("");
      }
    }
  });
});
