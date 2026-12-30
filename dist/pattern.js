/**
 * The rule `linear` for the patterns of a JSON Schema. The entry `/schema` uses this file, and the package does not export it.
 *
 * A regular expression of JavaScript tries one path, and goes back for the next path when the first one fails. The count
 * of paths can grow faster than the text. This file reads the syntax of a pattern, and gives an upper bound of the steps.
 * The bound is linear in the text, or the rule refuses the pattern. The rule refuses each pattern that it cannot bound,
 * so it also refuses some patterns that are fast.
 */
// Each ASCII character, and each other character that `\s` or `.` reads in a different way from its neighbours.
const SAMPLES = [
    ...Array.from({ length: 128 }, (_, code) => String.fromCharCode(code)),
    ..."\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff",
];
const NONE = 0n;
const REST = 1n << BigInt(SAMPLES.length);
/** The steps for each character of a text that the rule permits. */
export const MOST_STEPS_PER_CHARACTER = 256;
/** The steps before the first character that the rule permits. */
export const MOST_FIXED_STEPS = 10_000;
/** The characters of a pattern, and the levels of its groups, that the rule reads. */
export const MOST_PATTERN_LENGTH = 2_000;
const MOST_GROUPS = 50;
// The end of a read. The rule cannot bound the pattern, for the reason in `reason`.
class Refusal {
    reason;
    constructor(reason) {
        this.reason = reason;
    }
}
const refuse = (reason) => {
    throw new Refusal(reason);
};
const NOTHING = { kind: "nothing", first: NONE, empty: true, sure: true, probe: 0, wide: false };
const START = { kind: "start", first: NONE, empty: true, sure: false, probe: 1, wide: false };
const PLACE = { kind: "place", first: NONE, empty: true, sure: false, probe: 1, wide: false };
// A set with no sample is a set of other characters. With an empty set, two equal parts look different.
const character = (first) => ({ kind: "character", first: first === NONE ? REST : first, empty: false, sure: false, probe: 1, wide: true });
function sequence(parts) {
    if (parts.length === 1)
        return parts[0];
    if (parts.length === 0)
        return NOTHING;
    let first = NONE;
    let probe = 0;
    let open = true;
    for (const part of parts) {
        if (!open)
            break;
        first |= part.first;
        probe += part.probe;
        open = part.empty;
    }
    return { kind: "sequence", parts, first, empty: parts.every((part) => part.empty), sure: parts.every((part) => part.sure), probe, wide: parts.some((part) => part.wide) };
}
function choice(parts) {
    if (parts.length === 1)
        return parts[0];
    return {
        kind: "choice",
        parts,
        first: parts.reduce((all, part) => all | part.first, NONE),
        empty: parts.some((part) => part.empty),
        sure: parts.some((part) => part.sure),
        probe: parts.reduce((all, part) => all + part.probe, 1),
        wide: parts.some((part) => part.wide),
    };
}
function repeat(part, least, most) {
    if (most === 0)
        return NOTHING;
    if (least === 1 && most === 1)
        return part;
    if (part.empty)
        refuse("a repeat holds a part that can be empty");
    return { kind: "repeat", part, least, most, first: part.first, empty: least === 0, sure: least === 0, probe: part.probe + 1, wide: true };
}
// This function gives the characters of an escape or of a class. The engine tells which samples agree with it.
// `rest` tells that a character outside the samples can agree with it.
function charactersOf(source, unicode, rest) {
    const regex = new RegExp(`^${source}$`, unicode ? "u" : "");
    let set = rest ? REST : NONE;
    SAMPLES.forEach((sample, index) => {
        if (regex.test(sample))
            set |= 1n << BigInt(index);
    });
    return set;
}
// The escapes that agree with no character outside the samples: `\d`, `\w`, `\s`, the control characters, and a sign.
const PLAIN_ESCAPE = /\\(?:[dwsbfnrtv0]|[^A-Za-z0-9])/g;
const literal = (text) => {
    const index = SAMPLES.indexOf(text);
    return index < 0 ? REST : 1n << BigInt(index);
};
// This function reads the text of a pattern that the engine accepts. `unicode` tells the mode of the engine.
function parse(source, unicode) {
    let at = 0;
    const known = new Map();
    const setOf = (text, rest) => {
        const set = known.get(text) ?? charactersOf(text, unicode, rest);
        known.set(text, set);
        return character(set);
    };
    const take = (pattern) => {
        pattern.lastIndex = at;
        const found = pattern.exec(source)?.[0];
        if (found !== undefined)
            at += found.length;
        return found;
    };
    const readClass = () => {
        const start = at;
        for (at++; source[at] !== "]"; at++)
            if (source[at] === "\\")
                at++;
        at++;
        const text = source.slice(start, at);
        // The rest of the characters is out of the class only when each part of the class names characters of the samples.
        const plain = !text.startsWith("[^") && /^[\x20-\x7e]*$/.test(text) && !text.replace(PLAIN_ESCAPE, "").includes("\\");
        return setOf(text, !plain);
    };
    const readEscape = () => {
        const place = take(/\\[bB]/y);
        if (place !== undefined)
            return PLACE;
        const plain = take(/\\(?:[dwsfnrtv]|0(?!\d)|[^A-Za-z0-9])/y);
        if (plain !== undefined)
            return setOf(plain, false);
        const large = take(/\\[DWS]/y);
        if (large !== undefined)
            return setOf(large, true);
        const code = take(/\\(?:x[\dA-Fa-f]{2}|u[\dA-Fa-f]{4}|c[A-Za-z])/y);
        // Two escapes of a surrogate pair are one character in the Unicode mode. Each one gives REST, so two parts are safe.
        if (code !== undefined)
            return setOf(code, false);
        const property = unicode ? take(/\\(?:[pP]\{[^}]*\}|u\{[^}]*\})/y) : undefined;
        if (property !== undefined)
            return setOf(property, true);
        return refuse("it has a back reference, or an escape that the rule does not read");
    };
    const readAtom = (depth) => {
        const sign = source[at];
        switch (sign) {
            case "^":
                at++;
                return START;
            case "$":
                at++;
                return PLACE;
            case ".":
                at++;
                return setOf(".", true);
            case "[":
                return readClass();
            case "\\":
                return readEscape();
            case "(": {
                if (depth === MOST_GROUPS)
                    refuse(`it has more than ${MOST_GROUPS} levels of groups`);
                const open = take(/\((?:\?(?:[:=!]|<[^=!>][^>]*>))?/y);
                if (source[at] === "?")
                    refuse("it has a look back, or a group with flags");
                const inner = readChoice(depth + 1);
                at++;
                // A look ahead reads its full part before it refuses, so its probe is each step that does not grow with the text.
                return /^\(\?[=!]$/.test(open) ? { kind: "look", part: inner, first: NONE, empty: true, sure: false, probe: boundOf(inner, END, true, false).fixed + 1, wide: false } : inner;
            }
            case "{":
                return refuse("it has a { that starts no repeat");
            default: {
                const text = unicode ? String.fromCodePoint(source.codePointAt(at)) : sign;
                at += text.length;
                return character(literal(text));
            }
        }
    };
    function readChoice(depth) {
        const choices = [];
        let parts = [];
        for (; at < source.length && source[at] !== ")";) {
            if (source[at] === "|") {
                at++;
                choices.push(sequence(parts));
                parts = [];
                continue;
            }
            const atom = readAtom(depth);
            const count = take(/(?:[*+?]|\{\d+(?:,\d*)?\})\??/y);
            if (count === undefined)
                parts.push(atom);
            else {
                const [, least = "", comma, most = ""] = /^\{(\d+)(,?)(\d*)\}/.exec(count) ?? [];
                if (count.startsWith("{"))
                    parts.push(repeat(atom, Number(least), comma === "" ? Number(least) : most === "" ? Number.POSITIVE_INFINITY : Number(most)));
                else
                    parts.push(repeat(atom, count.startsWith("+") ? 1 : 0, count.startsWith("?") ? 1 : Number.POSITIVE_INFINITY));
            }
        }
        choices.push(sequence(parts));
        return choice(choices);
    }
    return readChoice(0);
}
// The end of the pattern or of a look ahead: a match is complete there.
const END = { first: NONE, sure: true, probe: 0 };
const bound = (ends, fixed, slope = 0, startSlope = slope, startFixed = fixed, fenced = false) => ({ ends, fixed, slope, startFixed, startSlope, fenced });
const MANY_ENDS = "a part with no limit comes after a repeat that can end at many characters";
// `fresh` tells that no part before this one read a character. `looped` tells that a repeat holds this part.
function boundOf(part, after, fresh, looped) {
    switch (part.kind) {
        case "character":
        case "place":
            return bound(1, 1);
        case "nothing":
            return bound(1, 0);
        case "start":
            return bound(1, 1, 0, 0, 1, true);
        case "look": {
            const inner = boundOf(part.part, END, fresh, looped);
            if (inner.slope > 0 && (!fresh || looped))
                refuse("a look ahead with no limit is not at the start of the pattern");
            return bound(1, inner.fixed + 1, inner.slope);
        }
        case "sequence":
            return sequenceBound(part.parts, after, fresh, looped);
        case "choice":
            return choiceBound(part.parts, after, fresh, looped);
        case "repeat":
            return repeatBound(part, after, fresh, looped);
    }
}
function sequenceBound(parts, after, fresh, looped) {
    const next = [];
    let rest = after;
    for (let index = parts.length - 1; index >= 0; index--) {
        const part = parts[index];
        next[index] = rest;
        rest = { first: part.empty ? part.first | rest.first : part.first, sure: part.sure && rest.sure, probe: part.probe + (part.empty ? rest.probe : 0) };
    }
    let [ends, fixed, slope, startFixed, startSlope, fenced, start] = [1, 0, 0, 0, 0, false, fresh];
    parts.forEach((part, index) => {
        const own = boundOf(part, next[index], start, looped);
        if (ends === Number.POSITIVE_INFINITY) {
            // The part starts one time for each character of the text.
            if (own.slope > 0)
                refuse(MANY_ENDS);
            slope += own.fixed;
            if (!fenced)
                startSlope += own.fixed;
        }
        else {
            fixed += ends * own.fixed;
            slope += ends * own.slope;
            if (!fenced) {
                startFixed += ends * own.startFixed;
                startSlope += ends * own.startSlope;
            }
        }
        ends *= own.ends;
        fenced ||= own.fenced;
        start &&= !part.wide;
    });
    return bound(ends, fixed, slope, startSlope, startFixed, fenced);
}
function choiceBound(parts, after, fresh, looped) {
    let taken = NONE;
    let shared = false;
    let empties = 0;
    let [sum, most, fixed, slope, startFixed, startSlope, fenced] = [0, 0, 1, 0, 1, 0, true];
    for (const part of parts) {
        const first = part.empty ? part.first | after.first : part.first;
        if (part.empty)
            empties++;
        shared ||= (taken & first) !== NONE || empties > 1;
        taken |= first;
        const own = boundOf(part, after, fresh, looped);
        sum += own.ends;
        most = Math.max(most, own.ends);
        fixed += own.fixed;
        slope += own.slope;
        startFixed += own.startFixed;
        startSlope += own.startSlope;
        fenced &&= own.fenced;
    }
    if (shared && looped)
        refuse("a repeat holds two alternatives that can start with the same character");
    return bound(shared ? sum : most, fixed, slope, startSlope, startFixed, fenced);
}
function repeatBound(part, after, fresh, looped) {
    const { part: body, least, most } = part;
    // The text can go on with one more round, or with the part after the repeat.
    const shared = least < most && (body.first & after.first) !== NONE;
    const again = most > 1;
    const inner = boundOf(body, { first: again ? body.first | after.first : after.first, sure: after.sure && least <= 1, probe: after.probe + (again ? body.probe : 0) }, fresh && !again, looped || again);
    const round = inner.fixed + 1 + after.probe;
    if (!again)
        return bound(shared ? inner.ends + 1 : inner.ends, round, inner.slope, inner.startSlope);
    if (inner.ends > 1)
        refuse("a repeat holds a part that can end at more than one character");
    const count = most - least + 1;
    const ends = shared ? (count > MOST_STEPS_PER_CHARACTER ? Number.POSITIVE_INFINITY : count) : 1;
    // The rounds read different characters of the text, so the steps of all rounds are one time the steps of the text. The
    // factor 2 is the last round, which can fail after it read the text.
    if (most * round <= MOST_STEPS_PER_CHARACTER)
        return bound(ends, most * round, 2 * inner.slope, 2 * inner.startSlope);
    const slope = round + 2 * inner.slope;
    // When no part after the repeat can fail, a start that comes to the end of round `least` is the last start.
    if (after.sure)
        return bound(ends, round * Math.max(least, 1), slope, 2 * inner.startSlope);
    return bound(ends, round, slope);
}
/**
 * This function gives the upper bound of the steps of a regular expression, or the reason that the rule refuses it. The
 * engine must accept `source` in the mode `unicode`.
 */
export function patternBound(source, unicode) {
    if (source.length > MOST_PATTERN_LENGTH)
        return `it has more than ${MOST_PATTERN_LENGTH} characters`;
    try {
        const all = boundOf(parse(source, unicode), END, true, false);
        if (all.startSlope > 0)
            return "a repeat with no limit can start at each character, because no ^ is before it";
        const perCharacter = all.slope + all.startFixed;
        if (all.fixed > MOST_FIXED_STEPS || perCharacter > MOST_STEPS_PER_CHARACTER)
            return "it can take too many steps for each character";
        return { fixed: all.fixed, perCharacter };
    }
    catch (reason) {
        if (reason instanceof Refusal)
            return reason.reason;
        throw reason;
    }
}
//# sourceMappingURL=pattern.js.map