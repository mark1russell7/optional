import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MOST_FIXED_STEPS, MOST_PATTERN_LENGTH, MOST_STEPS_PER_CHARACTER, patternBound } from "./pattern.ts";

// The property test has its own form of a pattern and its own matcher. The matcher tries the paths in the order of a
// JavaScript engine, and it counts its steps. Thus the test reads no time, and it does not use the parser of the rule.
type Form =
  | { readonly kind: "set"; readonly text: string; readonly old?: string; readonly has: (sign: string) => boolean }
  | { readonly kind: "start" | "end" }
  | { readonly kind: "look"; readonly part: Form; readonly not: boolean }
  | { readonly kind: "sequence" | "choice"; readonly parts: readonly Form[] }
  | { readonly kind: "repeat"; readonly part: Form; readonly least: number; readonly most: number; readonly lazy: boolean };

const LINE_ENDS = "\n\r\u2028\u2029";
const SETS: readonly Form[] = [
  { kind: "set", text: "a", has: (sign) => sign === "a" },
  { kind: "set", text: "b", has: (sign) => sign === "b" },
  { kind: "set", text: "-", old: "\\-", has: (sign) => sign === "-" },
  { kind: "set", text: "é", old: "\\é", has: (sign) => sign === "é" },
  { kind: "set", text: "[ab]", has: (sign) => sign === "a" || sign === "b" },
  { kind: "set", text: "[^a]", has: (sign) => sign !== "a" },
  { kind: "set", text: "\\w", has: (sign) => /[A-Za-z0-9_]/.test(sign) },
  { kind: "set", text: "\\S", has: (sign) => !/\s/.test(sign) },
  { kind: "set", text: "\\p{L}", has: (sign) => /\p{L}/u.test(sign) },
  { kind: "set", text: ".", has: (sign) => !LINE_ENDS.includes(sign) },
];

const countText = (least: number, most: number): string => {
  if (most === Number.POSITIVE_INFINITY) return least === 0 ? "*" : least === 1 ? "+" : `{${least},}`;
  if (least === 0 && most === 1) return "?";
  return least === most ? `{${least}}` : `{${least},${most}}`;
};

// This function gives the text of a pattern. With `old`, it writes the escapes that only the old mode permits.
function textOf(form: Form, old = false): string {
  const inner = (part: Form): string => textOf(part, old);
  switch (form.kind) {
    case "set":
      return old ? (form.old ?? form.text) : form.text;
    case "start":
      return "^";
    case "end":
      return "$";
    case "look":
      return `(?${form.not ? "!" : "="}${inner(form.part)})`;
    case "sequence":
      return form.parts.map((part) => (part.kind === "choice" ? `(?:${inner(part)})` : inner(part))).join("");
    case "choice":
      return form.parts.map(inner).join("|");
    case "repeat":
      return `${form.part.kind === "set" ? inner(form.part) : `(?:${inner(form.part)})`}${countText(form.least, form.most)}${form.lazy ? "?" : ""}`;
  }
}

type Order =
  | { readonly do: "read"; readonly has: (sign: string) => boolean }
  | { readonly do: "split"; first: number; second: number }
  | { readonly do: "go"; to: number }
  | { readonly do: "look"; readonly program: readonly Order[]; readonly not: boolean }
  | { readonly do: "start" | "end" | "match" };

function ordersOf(form: Form): Order[] {
  const orders: Order[] = [];
  const add = (part: Form): void => {
    switch (part.kind) {
      case "set":
        orders.push({ do: "read", has: part.has });
        return;
      case "start":
      case "end":
        orders.push({ do: part.kind });
        return;
      case "look":
        orders.push({ do: "look", program: ordersOf(part.part), not: part.not });
        return;
      case "sequence":
        for (const one of part.parts) add(one);
        return;
      case "choice": {
        const ends: { do: "go"; to: number }[] = [];
        part.parts.forEach((one, index) => {
          if (index === part.parts.length - 1) return add(one);
          const split = { do: "split" as const, first: orders.length + 1, second: 0 };
          orders.push(split);
          add(one);
          const end = { do: "go" as const, to: 0 };
          orders.push(end);
          ends.push(end);
          split.second = orders.length;
        });
        for (const end of ends) end.to = orders.length;
        return;
      }
      case "repeat": {
        for (let round = 0; round < part.least; round++) add(part.part);
        const splits: { first: number; second: number }[] = [];
        const open = (): { first: number; second: number } => {
          const split = { do: "split" as const, first: 0, second: 0 };
          orders.push(split);
          splits.push(split);
          return split;
        };
        const start = orders.length;
        const rounds = part.most === Number.POSITIVE_INFINITY ? 1 : part.most - part.least;
        const bodies: number[] = [];
        for (let round = 0; round < rounds; round++) {
          open();
          bodies.push(orders.length);
          add(part.part);
        }
        if (part.most === Number.POSITIVE_INFINITY) orders.push({ do: "go", to: start });
        splits.forEach((split, index) => {
          [split.first, split.second] = part.lazy ? [orders.length, bodies[index] as number] : [bodies[index] as number, orders.length];
        });
        return;
      }
    }
  };
  add(form);
  orders.push({ do: "match" });
  return orders;
}

interface Match {
  readonly found: boolean;
  readonly steps: number;
}

/** This function searches a text as a backtracking engine does. It stops after `most` steps. */
function search(orders: readonly Order[], text: string, most: number, starts: number = text.length + 1): Match {
  let steps = 0;
  const run = (program: readonly Order[], from: number): boolean => {
    const paths: number[] = [0, from];
    while (paths.length > 0) {
      let at = paths.pop() as number;
      let next = paths.pop() as number;
      for (;;) {
        if (++steps > most) return false;
        const order = program[next] as Order;
        if (order.do === "match") return true;
        if (order.do === "go") next = order.to;
        else if (order.do === "split") {
          paths.push(order.second, at);
          next = order.first;
        } else {
          if (order.do === "look") {
            if (run(order.program, at) === order.not) break;
          } else if (order.do === "read" ? at >= text.length || !order.has(text[at] as string) : order.do === "start" ? at !== 0 : at !== text.length) break;
          if (order.do === "read") at++;
          next++;
        }
      }
    }
    return false;
  };
  for (let from = 0; from < starts; from++) {
    if (run(orders, from)) return { found: true, steps };
    if (steps > most) break;
  }
  return { found: false, steps };
}

const set = fc.constantFrom(...SETS);
const COUNTS: readonly (readonly [number, number])[] = [[0, Number.POSITIVE_INFINITY], [1, Number.POSITIVE_INFINITY], [2, Number.POSITIVE_INFINITY], [0, 1], [2, 2], [1, 3], [0, 2]];
const { form } = fc.letrec<{ form: Form; sequence: Form; atom: Form }>((tie) => ({
  atom: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    { weight: 4, arbitrary: set },
    { weight: 4, arbitrary: fc.record({ kind: fc.constant("repeat" as const), part: fc.oneof({ weight: 2, arbitrary: set }, { weight: 1, arbitrary: tie("form") }, { weight: 1, arbitrary: fc.array(tie("sequence"), { minLength: 2, maxLength: 3 }).map((parts): Form => ({ kind: "choice", parts })) }), count: fc.constantFrom(...COUNTS), lazy: fc.boolean() }).map(({ count: [least, most], ...rest }): Form => ({ ...rest, least, most })) },
    { weight: 1, arbitrary: tie("form") },
  ),
  sequence: fc.array(tie("atom"), { minLength: 1, maxLength: 4 }).map((parts): Form => ({ kind: "sequence", parts })),
  form: fc.oneof({ weight: 3, arbitrary: tie("sequence") }, { weight: 1, arbitrary: fc.array(tie("sequence"), { minLength: 2, maxLength: 3 }).map((parts): Form => ({ kind: "choice", parts })) }),
}));
const START: Form = { kind: "start" };
const END: Form = { kind: "end" };
const whole = fc
  .record({ form, start: fc.integer({ min: 0, max: 4 }), look: fc.option(fc.record({ kind: fc.constant("look" as const), part: form, not: fc.boolean() }), { freq: 5 }), lookLast: fc.boolean(), end: fc.boolean() })
  .map((made): Form => {
    const look: Form[] = made.look === null ? [] : [made.look];
    return { kind: "sequence", parts: [...(made.start > 0 ? [START] : []), ...(made.lookLast ? [] : look), made.form, ...(made.lookLast ? look : []), ...(made.end ? [END] : [])] };
  });
const words = fc.array(fc.constantFrom("a", "b", "-", "é", " ", "\n"), { maxLength: 4 }).map((signs) => signs.join(""));
const texts = fc.record({ first: words, again: words.filter((word) => word !== ""), last: words });
const long = (text: { first: string; again: string; last: string }, length: number): string => text.first + text.again.repeat(Math.ceil(length / text.again.length)) + text.last;

describe("patternBound", () => {
  const seed = seedOf("optional/pattern") | 0;
  // One step of the bound is at most this count of steps of the matcher: a read, and the split and the jump of its repeat.
  const STEPS = 4;

  // Short words that repeat, each with an end that a pattern can refuse. A slow pattern is slow on one of them.
  const REPEATS = ["a", "b", "-", "é", " ", "ab", "ba", "a-", "b-", "aab"].flatMap((again) => ["", "!", "\n"].map((last) => ({ first: "", again, last })));

  it("holds for a text of 100,000 characters, for each pattern that the rule accepts", { timeout: 120_000 }, () => {
    let [accepted, repeats] = [0, 0];
    fc.assert(
      fc.property(whole, texts, (made, own) => {
        const source = textOf(made);
        const bound = patternBound(source, true);
        // The old mode permits an escape of each sign and of each character that is not ASCII. The answer is the same.
        if (!source.includes("\\p")) expect(patternBound(textOf(made, true), false), source).toEqual(bound);
        if (typeof bound === "string") return;
        accepted++;
        if (/[*+]|,\}/.test(source)) repeats++;
        const orders = ordersOf(made);
        const regex = new RegExp(source, "u");
        [own, ...REPEATS].forEach((sample, index) => {
          const text = long(sample, index === 0 ? 100_000 : 200);
          const most = STEPS * (bound.fixed + bound.perCharacter * (text.length + 1));
          const { found, steps } = search(orders, text, most);
          expect(steps, `${source} on ${JSON.stringify(sample)}`).toBeLessThanOrEqual(most);
          // The matcher agrees with the engine, so its steps are the steps of the pattern.
          expect(found, `${source} on ${JSON.stringify(sample)}`).toBe(regex.test(text));
        });
      }),
      { numRuns: 3000, seed },
    );
    // The property says something only when the rule accepts many patterns, and many of them have a repeat with no limit.
    expect(accepted).toBeGreaterThan(500);
    expect(repeats).toBeGreaterThan(150);
  });

  it("counts the parts that can be empty after a repeat", () => {
    const [a, b] = [SETS[0] as Form, SETS[1] as Form];
    const made: Form = { kind: "sequence", parts: [START, { kind: "repeat", part: a, least: 0, most: Number.POSITIVE_INFINITY, lazy: false }, ...Array.from({ length: 5 }, (): Form => ({ kind: "repeat", part: { kind: "sequence", parts: [b, a, b, a] }, least: 0, most: 1, lazy: false })), END] };
    const bound = patternBound(textOf(made), true);
    const { steps } = search(ordersOf(made), `${"a".repeat(10_000)}!`, 10_000_000);
    expect(typeof bound === "object" ? steps / (bound.perCharacter * 10_000) : 0).toBeLessThan(STEPS / 2);
  });

  it("refuses each pattern that needs a time with a square or more, in a small set of all patterns", { timeout: 120_000 }, () => {
    // Each pattern of two or three parts below, on each short text that repeats. The matcher finds the slow ones.
    const [a, b] = [SETS[0] as Form, SETS[1] as Form];
    const many = (part: Form): Form => ({ kind: "repeat", part, least: 0, most: Number.POSITIVE_INFINITY, lazy: false });
    const parts: Form[] = [a, b, many(a), many(SETS[4] as Form), many({ kind: "choice", parts: [a, { kind: "sequence", parts: [a, b] }] }), many({ kind: "sequence", parts: [many(a), b] })];
    let slow = 0;
    for (const start of [[], [START]]) {
      for (const one of parts) {
        for (const two of parts) {
          for (const three of parts) {
            const made: Form = { kind: "sequence", parts: [...start, one, two, three, END] };
            const orders = ordersOf(made);
            const isSlow = ["a", "b", "ab", "aab"].some((again) => {
              const steps = (count: number): number => search(orders, `${again.repeat(count)}!`, 200_000).steps;
              // A search that comes to its last step on the short text is slow too: the counts of the two texts are then equal.
              return steps(50) > 200_000 || steps(100) > 3 * steps(50);
            });
            if (!isSlow) continue;
            slow++;
            expect(typeof patternBound(textOf(made), true), textOf(made)).toBe("string");
          }
        }
      }
    }
    expect(slow).toBeGreaterThan(100);
  });

  it.each([
    ["a repeat in a repeat", "^(a+)+$", "end at more than one character"],
    ["a repeat in a repeat with a count", "^(?:a{1,3}){2,}$", "end at more than one character"],
    ["two alternatives with the same start", "^(?:a|ab)*$", "two alternatives"],
    ["two alternatives that overlap by a class", "^(?:\\d|\\w)+$", "two alternatives"],
    ["two repeats that can share a character", "^\\d+\\d+$", "after a repeat that can end at many characters"],
    ["two repeats around an optional sign", "^\\w+-?\\w+$", "after a repeat that can end at many characters"],
    ["a search with no start", "a+$", "no ^ is before it"],
    ["a search with no start and a class", "\\s+$", "no ^ is before it"],
    ["a repeat of an empty part", "^(?:a*)*$", "can be empty"],
    ["a look ahead in a repeat", "^(?:(?=.*b)a)*$", "look ahead with no limit"],
    ["a look ahead after a repeat", "^a*(?=.*b)", "look ahead with no limit"],
    ["a look back", "(?<=a)b", "look back"],
    ["a back reference", "^(a)\\1$", "back reference"],
    ["a name of a back reference", "^(?<x>a)\\k<x>$", "back reference"],
    ["many optional parts", `^${"a?".repeat(40)}$`, "too many steps"],
    ["a large count with no start", "[a-z]{1,900}@", "no ^ is before it"],
    ["a long pattern", "a".repeat(MOST_PATTERN_LENGTH + 1), "characters"],
    ["deep groups", `${"(".repeat(60)}a${")".repeat(60)}`, "levels of groups"],
  ])("refuses %s", (_, source, reason) => {
    expect(patternBound(source, true)).toContain(reason);
  });

  it.each([
    "^[a-z][a-z0-9-]*$",
    "^[a-z0-9]+(?:-[a-z0-9]+)*$",
    "^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$",
    "^\\d{4}-\\d{2}-\\d{2}(?:T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z)?$",
    "^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$",
    "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}",
    "^sha256:[0-9a-f]{64}$",
    "^v?(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-[0-9A-Za-z.-]+)?$",
    "^(?:[^\\s@]+)@[a-z0-9]+(?:\\.[a-z0-9]+)+$",
    "^https?://[^\\s/]+(?:/[^\\s]*)?$",
    "^\\S+\\s\\S+$",
    "^(?:GET|GETS|PUT|POST)$",
    "^(?=.*\\d)(?!.*--).{8,64}$",
    "^(?<year>\\d{4})$",
    "^\\p{Lu}\\p{Ll}*(?: \\p{Lu}\\p{Ll}*)*$",
    "^[\\u0041-\\u005a]+$",
    "^.*$",
    "\\S",
    "a+",
    "^x-",
    "",
  ])("accepts %s", (source) => {
    const bound = patternBound(source, true);
    expect(bound).toMatchObject({ perCharacter: expect.any(Number) as number });
    if (typeof bound === "object") {
      expect(bound.fixed).toBeLessThanOrEqual(MOST_FIXED_STEPS);
      expect(bound.perCharacter).toBeLessThanOrEqual(MOST_STEPS_PER_CHARACTER);
    }
  });

  it("reads a pattern of the old mode", () => {
    expect(() => new RegExp("^\\d+\\-\\d+$", "u")).toThrow();
    expect(patternBound("^\\d+\\-\\d+$", false)).toMatchObject({ perCharacter: expect.any(Number) as number });
    expect(patternBound("^[a]+]$", false)).toMatchObject({ perCharacter: expect.any(Number) as number });
    // The escape `\-` is the character `-`, so the two repeats of the first pattern share it. The repeats of `-` and `a` share none.
    expect(patternBound("^\\-+-+$", false)).toContain("a part with no limit comes after a repeat");
    expect(patternBound("^\\-+a+$", false)).toMatchObject({ perCharacter: expect.any(Number) as number });
    // The old mode also permits an escape of a character that is not ASCII.
    expect(patternBound("^\\é+\\é+$", false)).toContain("a part with no limit comes after a repeat");
    expect(patternBound("^\\é+a+$", false)).toMatchObject({ perCharacter: expect.any(Number) as number });
    expect(patternBound("^a{,2}$", false)).toContain("{ that starts no repeat");
    expect(patternBound("^\\a$", false)).toContain("escape");
  });
});
