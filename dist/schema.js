/**
 * The check of a value against a JSON Schema of draft 2020-12. `schemaChecker` reads a schema one time and gives a
 * checker. The checker gives a `Result`: the value, or its errors. A bad field has one error or more: one for each keyword
 * that refuses it. Each error has the path and the JSON Pointer of the field.
 *
 * The entry reads a schema as data. It makes no code from a text at run time, so it operates under a content security
 * policy with no `unsafe-eval`. This entry has no dependency, and the other entries do not change.
 */
import { err, ok } from "./index.js";
import { counted, isStackEnd, regexOf } from "./internal.js";
import { patternBound } from "./pattern.js";
import { decodeError, fieldOf, formatPointer, isPlainObject, isRecord, kindOf, parsePointer, readStep } from "./read.js";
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
export const UNTRUSTED_OPTIONS = /* @__PURE__ */ Object.freeze({ values: "json", patterns: "linear", maxDepth: 1000, maxSteps: 10_000_000, maxErrors: 10_000 });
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
};
const isReadKeyword = (key) => Object.hasOwn(KEYWORDS, key) && (KEYWORDS[key] !== "annotation" || key === "contentSchema");
const keywordsOf = (kind) => Object.freeze(Object.entries(KEYWORDS).filter((entry) => entry[1] === kind).map(([word]) => word));
/**
 * The keywords of draft 2020-12 that the checker applies. The checker also reads the schemas of `definitions`, the name
 * of `$defs` in older drafts. That word is not a keyword of draft 2020-12, so it is not in the list. The list is frozen.
 */
export const SUPPORTED_KEYWORDS = /* @__PURE__ */ keywordsOf("applied");
/**
 * The keywords of draft 2020-12 that the checker reads as annotations. They refuse no value. Draft 2020-12 gives
 * `format` and the three content keywords no check by default. The list is frozen.
 */
export const ANNOTATION_KEYWORDS = /* @__PURE__ */ keywordsOf("annotation");
/** The keywords of draft 2020-12 that the checker does not support, each with the reason. The record is frozen. */
export const UNSUPPORTED_KEYWORDS = /* @__PURE__ */ Object.freeze({
    $vocabulary: "The checker has one dialect: each vocabulary of draft 2020-12, with format as an annotation. A meta-schema cannot change the vocabularies. A $schema that names a different dialect is a problem of the schema.",
});
// The address of the meta-schema of draft 2020-12, the one dialect of the checker.
const DIALECT = "https://json-schema.org/draft/2020-12/schema";
const TYPES = new Set(["null", "boolean", "object", "array", "number", "string", "integer"]);
function blankPlan(base, document, pointer) {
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
// The parts of a URI reference with no fragment (RFC 3986, appendix B): the scheme, the authority, the path and the query.
const URI = /^(?:([^:/?#]+):)?(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?/;
// This function removes the segments `.` and `..` of a path (RFC 3986, section 5.2.4).
function withoutDots(path) {
    if (!path.includes("/.") && !path.startsWith("."))
        return path;
    const parts = path.split("/");
    const out = [];
    parts.forEach((part, index) => {
        const last = index === parts.length - 1;
        if (part === "..") {
            if (out.length > 1 || (out.length === 1 && out[0] !== ""))
                out.pop();
            if (last)
                out.push("");
        }
        else if (part === ".") {
            if (last)
                out.push("");
        }
        else
            out.push(part);
    });
    return out.join("/");
}
// The case of the scheme and of the host does not count (RFC 3986, section 6.2.2.1), so the text has them in lower case. The
// part of the authority before the last `@` is not the host.
const uriText = (scheme, authority, path, query) => {
    const host = authority === undefined ? 0 : authority.lastIndexOf("@") + 1;
    return `${scheme === undefined ? "" : `${scheme.toLowerCase()}:`}${authority === undefined ? "" : `//${authority.slice(0, host)}${authority.slice(host).toLowerCase()}`}${path}${query ?? ""}`;
};
// This function gives the target of a URI reference with no fragment against a base URI (RFC 3986, section 5.2.2).
// A base can be empty or relative: the target is then relative, and the checker compares the addresses as texts.
function resolveUri(base, reference) {
    const [, scheme, authority, path = "", query] = URI.exec(reference) ?? [];
    if (scheme !== undefined)
        return uriText(scheme, authority, withoutDots(path), query);
    const [, baseScheme, baseAuthority, basePath = "", baseQuery] = URI.exec(base) ?? [];
    if (authority !== undefined)
        return uriText(baseScheme, authority, withoutDots(path), query);
    if (path === "")
        return uriText(baseScheme, baseAuthority, basePath, query ?? baseQuery);
    if (path.startsWith("/"))
        return uriText(baseScheme, baseAuthority, withoutDots(path), query);
    const folder = baseAuthority !== undefined && basePath === "" ? "/" : basePath.slice(0, basePath.lastIndexOf("/") + 1);
    return uriText(baseScheme, baseAuthority, withoutDots(folder + path), query);
}
// This function gives the two parts of a URI reference: the text before the first `#`, and the fragment after it.
function splitFragment(reference) {
    const hash = reference.indexOf("#");
    return hash < 0 ? [reference, ""] : [reference.slice(0, hash), reference.slice(hash + 1)];
}
/**
 * This function gives the JSON Pointer (RFC 6901) of a path, for example `/items/0/id`.
 *
 * @deprecated Use `formatPointer` of the entry `/read`. It is the same function.
 */
export function pointerText(path) {
    return formatPointer(path);
}
// The bound of a pattern that the rule `any` accepts: one read of the text. The time of such a pattern can be longer.
const READ_ONCE = { fixed: 0, perCharacter: 1 };
// This function gives the regular expression of a pattern, or the problem of the pattern under the rule of the options.
function patternOf(registry, source) {
    let regex;
    try {
        regex = regexOf(source);
    }
    catch {
        return "the text of a regular expression";
    }
    const bound = registry.linear ? patternBound(source, regex.unicode) : READ_ONCE;
    return typeof bound === "string" ? `a pattern with a linear time, but ${bound}` : { source, regex, bound };
}
const isCount = (value) => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isNames = (value) => Array.isArray(value) && value.every((name) => typeof name === "string");
// This function gives the problem of a value of `enum` or `const` under the rule `json`, or `undefined`. A value that JSON
// does not have is equal to no value that the rule accepts. The function reads each list and each record one time, and it
// keeps them in a list and not on the stack. Thus it reads a deep constant to its end, and a constant that holds itself has an end.
function constantProblem(registry, value) {
    if (!registry.json)
        return undefined;
    const parts = [];
    const seen = new Set();
    // This function gives the problem of one value, and keeps a list or a record for the loop below.
    const read = (item, at) => {
        if (isJsonScalar(item))
            return undefined;
        if (!isJsonPart(item)) {
            const { pointer, expected } = notJson(item, at);
            return `JSON does not have the value${pointer === "" ? "" : ` at ${pointer}`}: it is not ${expected}`;
        }
        if (!seen.has(item))
            parts.push({ part: item, at });
        seen.add(item);
        return undefined;
    };
    let problem = read(value, undefined);
    for (const { part, at } of parts) {
        const names = Array.isArray(part) ? undefined : Object.keys(part);
        const count = names?.length ?? part.length;
        for (let index = 0; index < count && problem === undefined; index++) {
            const key = names === undefined ? index : names[index];
            problem = read(part[key], { up: at, key });
        }
        if (problem !== undefined)
            break;
    }
    return problem;
}
// This function reads one schema and each schema below it. The schemas that it is in wait in a list, not on the stack of
// the program, so a deep schema does not fill the stack.
function readSchema(registry, unread) {
    const open = [];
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
        if (outer === undefined)
            return step.value;
        reader = outer;
        step = reader.next(step.value);
    }
}
// The steps of a new read of a shared record. The read makes one more plan, and it looks through the other plans of the record.
const STEPS_OF_A_NEW_READ = 1000;
// This function reads one schema. It asks for the node of each schema below it with `yield`. It gives the plan of a
// record, or the boolean. A problem goes to the registry, and the read continues, so one call gives each problem of a schema.
function* schemaReader(registry, { raw, base: parentBase, document, pointer, depth }) {
    if (typeof raw === "boolean")
        return raw;
    if (!isRecord(raw)) {
        registry.problems.push({ document, pointer, keyword: "", problem: `a schema is a record or a boolean, not ${kindOf(raw)}` });
        return true;
    }
    // A record that holds itself, with a relative `$id`, has a new address at each level. Its first plan is the plan of each level.
    const outer = registry.open.get(raw);
    if (outer !== undefined)
        return outer;
    if (depth > registry.maxDepth) {
        registry.problems.push({ document, pointer, keyword: "maxDepth", problem: `the schema has more than ${counted(registry.maxDepth, "level")}` });
        return true;
    }
    let base = parentBase;
    const bad = (keyword, problem) => {
        registry.problems.push({ document, pointer: `${pointer}${formatPointer([keyword])}`, keyword, problem });
    };
    if (Object.hasOwn(raw, "$id")) {
        const id = raw["$id"];
        const [uri, fragment] = typeof id === "string" ? splitFragment(id) : ["", "#"];
        if (fragment !== "")
            bad("$id", "an $id is a text with no fragment");
        else {
            base = resolveUri(parentBase, uri);
            const other = registry.roots.get(base);
            if (other !== undefined && other !== raw)
                bad("$id", `two schemas have the address ${base}`);
            else
                registry.roots.set(base, raw);
        }
    }
    const first = registry.plans.get(raw);
    const known = planWith(first, base);
    if (known !== undefined)
        return known;
    // A schema that a program made can have one record at a count of addresses that doubles at each level.
    if (first !== undefined && ++registry.again * STEPS_OF_A_NEW_READ > registry.maxSteps) {
        if (!registry.problems.some((problem) => problem.keyword === "maxSteps"))
            registry.problems.push({ document, pointer, keyword: "maxSteps", problem: `the read of the schema has more than ${registry.maxSteps} steps, because it has shared records at too many addresses` });
        return first;
    }
    const plan = blankPlan(base, document, pointer);
    if (first === undefined)
        registry.plans.set(raw, plan);
    else
        [plan.other, first.other] = [first.other, plan];
    if (Object.hasOwn(raw, "$id"))
        registry.open.set(raw, plan);
    const below = (value, ...keys) => ({ raw: value, base, document, pointer: `${pointer}${formatPointer(keys)}`, depth: depth + 1 });
    for (const key of Object.keys(raw)) {
        const value = raw[key];
        if (!isReadKeyword(key)) {
            // An annotation, or a word that draft 2020-12 does not have. The checker ignores it, as the specification tells.
            if (registry.strict && !Object.hasOwn(KEYWORDS, key))
                bad(key, fieldOf(UNSUPPORTED_KEYWORDS, key) ?? "draft 2020-12 has no keyword with this name, so the checker does not apply it");
            continue;
        }
        switch (key) {
            case "$schema":
                if (typeof value !== "string" || splitFragment(value)[0] !== DIALECT || splitFragment(value)[1] !== "")
                    bad(key, `the dialect of the checker is ${DIALECT}`);
                break;
            case "$anchor":
            case "$dynamicAnchor":
                if (typeof value !== "string" || !/^[A-Za-z_][-\w.]*$/.test(value))
                    bad(key, "an anchor is a name: a letter or _, then letters, digits, -, _ and .");
                else {
                    const name = `${base}#${value}`;
                    const other = registry.anchors.get(name);
                    if (other !== undefined && other !== plan)
                        bad(key, `two schemas have the anchor ${name}`);
                    registry.anchors.set(name, plan);
                    if (key === "$dynamicAnchor")
                        registry.dynamics.set(name, plan);
                }
                break;
            case "$ref":
            case "$dynamicRef":
                if (typeof value !== "string")
                    bad(key, "a reference is a text");
                else
                    registry.references.push({ plan, keyword: key, text: value, pointer: `${pointer}/${key}` });
                break;
            case "type": {
                const names = Array.isArray(value) ? value : [value];
                if (names.length > 0 && names.every((name) => typeof name === "string" && TYPES.has(name))) {
                    plan.type = [...new Set(names)];
                    plan.typeText = plan.type.join(" or ");
                }
                else
                    bad(key, "a type is one of null, boolean, object, array, number, string and integer, or an array of them");
                break;
            }
            case "enum":
                if (!Array.isArray(value))
                    bad(key, "an enum is an array");
                else {
                    plan.enum = value;
                    // The set finds `NaN`, but `NaN` is equal to no value.
                    plan.enumPlain = new Set(value.filter((item) => !isPart(item) && !Number.isNaN(item)));
                    plan.enumDeep = value.filter(isPart);
                    const problem = constantProblem(registry, value);
                    if (problem !== undefined)
                        bad(key, problem);
                }
                break;
            case "const": {
                plan.hasConst = true;
                plan.const = value;
                const problem = constantProblem(registry, value);
                if (problem !== undefined)
                    bad(key, problem);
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
                if (isCount(value))
                    plan[key] = value;
                else
                    bad(key, "the value is an integer of 0 or more");
                break;
            case "minimum":
            case "maximum":
            case "exclusiveMinimum":
            case "exclusiveMaximum":
                if (typeof value === "number" && Number.isFinite(value))
                    plan[key] = value;
                else
                    bad(key, "the value is a number");
                break;
            case "multipleOf":
                if (typeof value === "number" && Number.isFinite(value) && value > 0)
                    plan.multipleOf = value;
                else
                    bad(key, "the value is a number more than 0");
                break;
            case "pattern": {
                const regex = typeof value === "string" ? patternOf(registry, value) : "the text of a regular expression";
                if (typeof regex === "string")
                    bad(key, `a pattern is ${regex}`);
                else
                    plan.pattern = regex;
                break;
            }
            case "uniqueItems":
                if (typeof value === "boolean")
                    plan.uniqueItems = value;
                else
                    bad(key, "the value is a boolean");
                break;
            case "required":
                if (isNames(value))
                    plan.required = [...new Set(value)];
                else
                    bad(key, "the value is an array of texts");
                break;
            case "dependentRequired":
                if (isRecord(value) && Object.values(value).every(isNames))
                    plan.dependentRequired = Object.entries(value).map(([name, names]) => [name, [...new Set(names)]]);
                else
                    bad(key, "the value is a record of arrays of texts");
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
                    const nodes = [];
                    for (let index = 0; index < value.length; index++)
                        nodes.push(yield below(value[index], key, index));
                    plan[key] = nodes;
                }
                else
                    bad(key, "the value is an array of one schema or more");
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
                const entries = [];
                for (const name of Object.keys(value))
                    entries.push([name, yield below(value[name], key, name)]);
                if (key === "properties")
                    plan.properties = new Map(entries);
                else if (key === "dependentSchemas")
                    plan.dependentSchemas = entries;
                else if (key === "patternProperties") {
                    const patterns = [];
                    for (const [source, node] of entries) {
                        const regex = patternOf(registry, source);
                        if (typeof regex === "string")
                            bad(key, `the key ${JSON.stringify(source)} is not ${regex}`);
                        else
                            patterns.push([regex, node, source]);
                    }
                    plan.patternProperties = patterns;
                }
                break;
            }
            case "$id":
                // The code before the loop reads it, because each other keyword needs the base URI.
                break;
            default:
                key;
        }
    }
    plan.tracks = plan.unevaluatedItems !== undefined || plan.unevaluatedProperties !== undefined;
    registry.open.delete(raw);
    return plan;
}
// This function gives the plan of a record at one base URI, from the first plan of the record.
function planWith(first, base) {
    let plan = first;
    while (plan !== undefined && plan.base !== base)
        plan = plan.other;
    return plan;
}
// This function gives the plan of a schema record at a place with the base URI `base`. A record with an `$id` has its own base.
function planAt(registry, raw, base) {
    const first = isRecord(raw) ? registry.plans.get(raw) : undefined;
    if (first === undefined)
        return undefined;
    const id = fieldOf(raw, "$id");
    return planWith(first, typeof id === "string" ? resolveUri(base, splitFragment(id)[0]) : base);
}
// This function gives the plan of the schema at an address. The address of a record is its own base URI, or the base URI of
// the place that holds the record.
function planOfAddress(registry, address) {
    const root = registry.roots.get(address);
    return (isRecord(root) ? planWith(registry.plans.get(root), address) : undefined) ?? planAt(registry, root, address);
}
// This function gives the key of an anchor. A document of the option `schemas` can have an `$id` of its own. Its anchors
// are then at that address, and not at the address of the option.
const anchorKey = (registry, address, name) => `${planOfAddress(registry, address)?.base ?? address}#${name}`;
// This function finds the schema of an address and a fragment. A fragment is empty, a JSON Pointer or the name of an anchor.
function findSchema(registry, address, fragment) {
    if (fragment !== "" && !fragment.startsWith("/"))
        return registry.anchors.get(anchorKey(registry, address, fragment));
    const steps = parsePointer(fragment);
    if (steps === undefined || !registry.roots.has(address))
        return undefined;
    let current = registry.roots.get(address);
    let plan = planOfAddress(registry, address);
    // The base URI, the document and the JSON Pointer in the document of the last schema record on the way.
    let base = address;
    let document = address;
    let pointer = "";
    for (const step of steps) {
        if (plan !== undefined)
            [base, document, pointer] = [plan.base, plan.document, plan.pointer];
        current = readStep(current, step);
        pointer += formatPointer([step]);
        plan = planAt(registry, current, base);
    }
    if (typeof current === "boolean")
        return current;
    if (!isRecord(current))
        return undefined;
    // The target can be a record that no keyword of the specification holds, for example a value of `examples`. It is read now.
    return plan ?? readSchema(registry, { raw: current, base, document, pointer, depth: 1 });
}
// This function gives each reference its target. The list of references grows when a target is read for the first time.
function linkReferences(registry) {
    for (let index = 0; index < registry.references.length; index++) {
        const { plan, keyword, text, pointer } = registry.references[index];
        const [uri, encoded] = splitFragment(text);
        const address = uri === "" ? plan.base : resolveUri(plan.base, uri);
        let fragment;
        try {
            fragment = decodeURIComponent(encoded);
        }
        catch {
            fragment = encoded;
        }
        const target = findSchema(registry, address, fragment);
        if (target === undefined)
            registry.problems.push({ document: plan.document, pointer, keyword, problem: `no schema is at ${text}` });
        else if (keyword === "$ref")
            plan.ref = target;
        else {
            plan.dynamicRef = target;
            if (registry.dynamics.get(anchorKey(registry, address, fragment)) === target)
                plan.dynamicName = fragment;
        }
    }
}
// The schemas that a plan applies to the same value, each with its keyword. A loop of them never ends, because no step goes
// into the value. The keywords `then` and `else` have no effect with no `if`.
function* samePlace(plan) {
    yield ["$ref", plan.ref];
    yield ["$dynamicRef", plan.dynamicRef];
    for (const word of ["allOf", "anyOf", "oneOf"])
        for (const node of plan[word] ?? [])
            yield [word, node];
    yield ["not", plan.not];
    if (plan.if !== undefined)
        for (const word of ["if", "then", "else"])
            yield [word, plan[word]];
    for (const [, node] of plan.dependentSchemas ?? [])
        yield ["dependentSchemas", node];
}
// This function adds a problem for each loop of schemas on the same value, for example `{ "$ref": "#" }`. The place of the
// problem is the keyword that closes the loop.
function findLoops(registry) {
    const open = new Set();
    const closed = new Set();
    // The walk keeps its own list of the open plans, so a long chain of references does not fill the stack.
    const walk = [];
    const enter = (plan) => {
        open.add(plan);
        walk.push({ plan, next: samePlace(plan) });
    };
    const search = (start) => {
        if (!closed.has(start))
            enter(start);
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
                if (!open.has(next))
                    enter(next);
                else
                    registry.problems.push({ document: top.plan.document, pointer: `${top.plan.pointer}/${keyword}`, keyword, problem: "the schema refers to itself with no step into the value, so a check never ends" });
            }
        }
    };
    for (const first of registry.plans.values())
        for (let plan = first; plan !== undefined; plan = plan.other)
            search(plan);
}
const stepOf = (up, word, key) => ({ up, word, key });
const blankSeen = () => ({ all: false, count: 0, keys: undefined, tried: undefined });
// This function adds the fields and the items of `source` to `target`. It does not read `tried` of `source`.
function addSeen(target, source) {
    target.all ||= source.all;
    target.count = Math.max(target.count, source.count);
    if (source.keys !== undefined) {
        target.keys ??= new Set();
        for (const key of source.keys)
            target.keys.add(key);
    }
}
const blankRun = (dynamics, limits, steps, picks) => ({ scope: [], dynamics, active: [], limits, depth: 0, steps, held: 0, loops: 0, collects: false, picks });
// The end of a check at a limit. The checker throws it out of all its levels, and gives an error in its place.
class Stop {
    limit;
    // The number of the limit, when it is not the number of the options.
    most;
    constructor(limit, most) {
        this.limit = limit;
        this.most = most;
    }
}
function spend(run, steps) {
    run.steps -= steps;
    if (run.steps < 0)
        throw new Stop("maxSteps");
}
// The steps of a loop with little work at each turn, for example the read of the names of a record.
const smallSteps = (count) => count >>> 4;
// This function tells if a pattern matches a text. It first counts the steps of the bound of the pattern. The count can be
// larger than 32 bits, so it does not use `smallSteps`.
function matches(run, pattern, text) {
    spend(run, Math.floor((pattern.bound.fixed + pattern.bound.perCharacter * text.length) / 16));
    return pattern.regex.test(text);
}
function fault(at, from, keyword, ownStep, expected, found, key) {
    // The trail goes from the field up to the root, so the path is made in the reverse order. A missing field `key` is the last part.
    const path = key === undefined ? [] : [key];
    for (let trail = at; trail !== undefined; trail = trail.up)
        path.push(trail.key);
    path.reverse();
    let schemaPointer = ownStep ? `/${keyword}` : "";
    for (let step = from; step !== undefined; step = step.up)
        schemaPointer = `/${step.word}${step.key === undefined ? "" : formatPointer([step.key])}${schemaPointer}`;
    return { path, expected, found, pointer: formatPointer(path), keyword, schemaPointer };
}
// This function adds one error to a list of the check.
function hold(run, errors, error) {
    spend(run, smallSteps(error.pointer.length + error.schemaPointer.length));
    errors.push(error);
    run.held++;
}
// This function tells if a schema that refuses the value ends its check. It ends with no list of errors, and with full lists.
const isFull = (run, errors) => errors === undefined || run.held >= run.limits.maxErrors;
// The most levels of a comparison with no limit. A value with more levels is a value that holds itself.
const MOST_COMPARED_LEVELS = 100_000;
// This function tells if two JSON values are equal. The order of the fields of a record does not count. The levels that it
// is in wait in a list, not on the stack of the program, so a deep value does not fill the stack.
function sameValue(run, a, b) {
    if (a === b)
        return true;
    if (!isPair(a, b))
        return false;
    const most = Math.min(run.limits.maxDepth - run.depth + 1, MOST_COMPARED_LEVELS);
    const open = [];
    let pair = comparedOf(run, a, b);
    while (pair !== undefined) {
        if (open.length >= most)
            throw new Stop("maxDepth", most === MOST_COMPARED_LEVELS ? most : undefined);
        if (pair.next === pair.count) {
            pair = open.pop();
            if (pair === undefined)
                return true;
            continue;
        }
        const key = pair.names === undefined ? pair.next : pair.names[pair.next];
        pair.next++;
        if (pair.names !== undefined && !Object.hasOwn(pair.right, key))
            return false;
        const [left, right] = [pair.left[key], pair.right[key]];
        if (left === right)
            continue;
        if (!isPair(left, right))
            return false;
        open.push(pair);
        pair = comparedOf(run, left, right);
    }
    return false;
}
// This function starts the comparison of two lists or two records. A different kind or a different count gives `undefined`.
function comparedOf(run, left, right) {
    spend(run, 1);
    const names = Array.isArray(left) ? undefined : Object.keys(left);
    const count = names?.length ?? left.length;
    if (Array.isArray(right) !== (names === undefined) || count !== (names === undefined ? right.length : Object.keys(right).length))
        return undefined;
    spend(run, smallSteps(count));
    return { left: left, right: right, names, count, next: 0 };
}
// This function tells if a value is a list or a record, so it can hold more values.
const isPart = (value) => typeof value === "object" && value !== null;
const isPair = (a, b) => isPart(a) && isPart(b);
// The most levels and the most parts of a value that its text holds.
const MOST_TEXT_LEVELS = 64;
const MOST_TEXT_PARTS = 10_000;
// This function gives a text of a value. Two equal values have the same text, also when the order of their fields is
// different. The text reads only the first levels and the first parts: a deep value does not fill the stack, and a value
// that holds one record many times does not double the text at each level.
function textOfValue(run, value, level, read) {
    if (typeof value === "string") {
        spend(run, smallSteps(value.length));
        return `${value.length}:${value}`;
    }
    if (typeof value !== "object" || value === null)
        return typeof value === "function" ? "function" : String(value);
    if (level > MOST_TEXT_LEVELS || read.parts > MOST_TEXT_PARTS)
        return "...";
    spend(run, 1);
    if (Array.isArray(value)) {
        const length = Math.min(value.length, MOST_TEXT_PARTS);
        spend(run, smallSteps(length));
        let text = `[${value.length}:`;
        for (let index = 0; index < length && ++read.parts <= MOST_TEXT_PARTS; index++)
            text += `${textOfValue(run, value[index], level + 1, read)},`;
        return `${text}]`;
    }
    const keys = Object.keys(value).sort();
    spend(run, smallSteps(keys.length));
    let text = `{${keys.length}:`;
    for (const key of keys) {
        if (++read.parts > MOST_TEXT_PARTS)
            break;
        text += `${textOfValue(run, key, level, read)}=${textOfValue(run, value[key], level + 1, read)},`;
    }
    return `${text}}`;
}
// This function tells if each item of an array is different from each other item. It compares two records or lists only
// when their texts are the same, so the count of comparisons does not grow with the square of the items.
function allDifferent(run, items) {
    spend(run, smallSteps(items.length));
    const plain = new Set();
    const deep = new Map();
    for (const item of items) {
        if (typeof item === "object" && item !== null) {
            const text = textOfValue(run, item, 1, { parts: 0 });
            const others = deep.get(text);
            if (others === undefined)
                deep.set(text, [item]);
            else {
                for (const other of others)
                    if (sameValue(run, other, item))
                        return false;
                others.push(item);
            }
        }
        else {
            if (plain.has(item))
                return false;
            plain.add(item);
        }
    }
    return true;
}
// This function gives the length of a text in Unicode code points. A surrogate pair is one code point. The home of this
// count is `textLength` of `@mark1russell7/text`. This copy stays, because the package has no dependency.
function codePoints(text) {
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
function decimalOf(value) {
    const [mantissa = "0", exponent = "0"] = String(value).split("e");
    const [whole = "0", fraction = ""] = mantissa.split(".");
    return [BigInt(whole + fraction), Number(exponent) - fraction.length];
}
// This function tells if a number is a multiple of a step. The arithmetic is exact on the decimal text of each number,
// so 0.3 is a multiple of 0.1, and a large number does not overflow. The home of exact fractions is `@mark1russell7/rational`.
// This small copy stays, because the package has no dependency. A property test compares it with a second calculation.
function isMultiple(value, step) {
    if (Number.isSafeInteger(value) && Number.isSafeInteger(step))
        return value % step === 0;
    const [a, aPower] = decimalOf(value);
    const [b, bPower] = decimalOf(step);
    const low = Math.min(aPower, bPower);
    return (a * 10n ** BigInt(aPower - low)) % (b * 10n ** BigInt(bPower - low)) === 0n;
}
function isType(type, value) {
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
function shortText(value) {
    const open = [value];
    for (let count = 0; open.length > 0; count++) {
        const part = open.pop();
        if (count === MOST_SHORT_TEXT || typeof part === "bigint" || (typeof part === "string" && part.length > MOST_SHORT_TEXT))
            return "";
        if (typeof part !== "object" || part === null)
            continue;
        const parts = Array.isArray(part) ? part : Object.values(part);
        if (parts.length > MOST_SHORT_TEXT)
            return "";
        open.push(...parts);
    }
    const text = JSON.stringify(value);
    return text !== undefined && text.length <= MOST_SHORT_TEXT ? text : "";
}
// This function gives the words of `pattern` for an error. A long pattern does not go into each error.
const patternWords = ({ source }) => (source.length <= MOST_SHORT_TEXT ? `a text that matches ${source}` : "a text that matches the pattern of the schema");
function enumWords(plan, values) {
    if (values.length === 0)
        return "no value";
    const text = (plan.enumText ??= shortText(values));
    if (text === "" && values.length === 1)
        return "the one value of the schema";
    return text === "" ? `one of the ${values.length} values of the schema` : `one of ${text.slice(1, -1)}`;
}
function constWords(plan) {
    const text = (plan.constText ??= shortText(plan.const));
    return text === "" ? "the constant of the schema" : text;
}
const isJsonScalar = (value) => value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
const isJsonPart = (value) => Array.isArray(value) || isPlainObject(value);
// The error of a value that is not a scalar and not a part of JSON.
const notJson = (value, at) => fault(at, undefined, "values", false, typeof value === "number" ? "a finite number" : "a JSON value", kindOf(value));
// This function tells if JSON has a value, with each value in it. It adds one error for each value that JSON does not have,
// until the list is full. The level of the value is `depth`.
function isJson(run, value, at, depth, errors) {
    if (isJsonScalar(value))
        return true;
    if (!isJsonPart(value)) {
        hold(run, errors, notJson(value, at));
        return false;
    }
    if (depth > run.limits.maxDepth)
        throw new Stop("maxDepth");
    spend(run, 1);
    const names = Array.isArray(value) ? undefined : Object.keys(value);
    const count = names?.length ?? value.length;
    spend(run, smallSteps(count));
    let valid = true;
    for (let index = 0; index < count && (valid || !isFull(run, errors)); index++) {
        const key = names === undefined ? index : names[index];
        if (!isJson(run, value[key], { up: at, key }, depth + 1, errors))
            valid = false;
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
function accepts(node, value, at, from, run, errors, seen) {
    spend(run, 1);
    if (typeof node === "boolean") {
        if (!node && errors !== undefined)
            hold(run, errors, fault(at, from, from?.word ?? "false", false, "no value", kindOf(value)));
        return node;
    }
    if (++run.depth > run.limits.maxDepth)
        throw new Stop("maxDepth");
    const entered = run.scope[run.scope.length - 1] !== node.base;
    if (entered)
        run.scope.push(node.base);
    const local = node.tracks || seen !== undefined ? blankSeen() : undefined;
    let valid = true;
    keywords: {
        if (node.ref !== undefined && !acceptsTarget(node.ref, "$ref", value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (node.dynamicRef !== undefined && !acceptsTarget(dynamicTarget(node, node.dynamicRef, run), "$dynamicRef", value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (!acceptsKind(node, value, at, from, run, errors)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (Array.isArray(value) ? !acceptsList(node, value, at, from, run, errors, local) : isRecord(value) && !acceptsRecord(node, value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (node.dependentSchemas !== undefined && isRecord(value) && !acceptsDependents(node.dependentSchemas, value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (node.allOf !== undefined && !acceptsAllOf(node.allOf, value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (node.anyOf !== undefined && !acceptsOneOf(node.anyOf, "anyOf", value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (node.oneOf !== undefined && !acceptsOneOf(node.oneOf, "oneOf", value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        if (node.not !== undefined) {
            const loops = run.loops;
            const accepted = accepts(node.not, value, undefined, undefined, run, undefined, undefined);
            if (accepted || run.loops !== loops) {
                valid = false;
                if (refuse(run, errors, value, at, from, "not", accepted ? "a value that the schema of not refuses" : LOOP_WORDS))
                    break keywords;
            }
        }
        if (node.if !== undefined && !acceptsChoice(node, node.if, value, at, from, run, errors, local)) {
            valid = false;
            if (isFull(run, errors))
                break keywords;
        }
        // These two keywords come last: they read what each other keyword of the record examined. When the record already
        // fails, the fields of the schemas that failed also count, so the errors do not repeat a bad field.
        if (node.tracks && local !== undefined && !acceptsRest(node, value, at, from, run, errors, local, valid ? undefined : local.tried))
            valid = false;
    }
    if (entered)
        run.scope.pop();
    run.depth--;
    if (seen !== undefined && local !== undefined)
        giveSeen(seen, local, valid, run, errors !== undefined);
    return valid;
}
// This function gives the fields and the items of a schema to the schema above it.
function giveSeen(seen, local, valid, run, collects) {
    spend(run, smallSteps((local.keys?.size ?? 0) + (local.tried?.keys?.size ?? 0)));
    if (valid)
        addSeen(seen, local);
    // A schema that fails gives no annotations. Its fields go only to `tried`, which changes the errors and not the result.
    else if (collects)
        addSeen((seen.tried ??= blankSeen()), local);
    if (collects && local.tried !== undefined)
        addSeen((seen.tried ??= blankSeen()), local.tried);
}
// This function records one bad field in the list of errors, if there is one. It gives `true` when the check stops.
function refuse(run, errors, value, at, from, keyword, expected, key) {
    if (errors !== undefined)
        hold(run, errors, fault(at, from, keyword, true, expected, key === undefined ? kindOf(value) : "undefined", key));
    return isFull(run, errors);
}
// The expected value of a check that a loop stops. A schema in a loop gives no answer, so `not`, `if`, `contains` and `oneOf`
// do not read its refusal as a yes: they refuse the value too.
const LOOP_WORDS = "a check that ends, but the schema and the value make a loop";
// This function applies the target of a reference. A target that the check is already in, on the same value, is a loop: a
// `$dynamicRef` can make a loop that the read of the schema does not see, and an object that holds itself makes a loop
// too. The loop is an error, not a check that never ends.
function acceptsTarget(target, word, value, at, from, run, errors, local) {
    if (typeof target === "boolean")
        return accepts(target, value, at, stepOf(from, word), run, errors, local);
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
function isActive(run, plan, value) {
    for (const entry of run.active)
        if (entry.plan === plan && Object.is(entry.value, value))
            return true;
    return false;
}
// This function gives the target of `$dynamicRef`: the anchor of the outermost schema resource of the check that has the name.
function dynamicTarget(plan, target, run) {
    if (plan.dynamicName === undefined)
        return target;
    spend(run, smallSteps(run.scope.length));
    for (const base of run.scope) {
        const outer = run.dynamics.get(`${base}#${plan.dynamicName}`);
        if (outer !== undefined)
            return outer;
    }
    return target;
}
// The keywords of one value with no value in it: `type`, `enum`, `const`, and the keywords of a text and of a number.
function acceptsKind(plan, value, at, from, run, errors) {
    let valid = true;
    if (plan.type !== undefined && !plan.type.some((type) => isType(type, value))) {
        valid = false;
        if (refuse(run, errors, value, at, from, "type", plan.typeText))
            return valid;
    }
    if (plan.enum !== undefined) {
        if (!isInEnum(plan, value, run)) {
            valid = false;
            if (refuse(run, errors, value, at, from, "enum", enumWords(plan, plan.enum)))
                return valid;
        }
    }
    if (plan.hasConst && !sameValue(run, plan.const, value)) {
        valid = false;
        if (refuse(run, errors, value, at, from, "const", constWords(plan)))
            return valid;
    }
    if (typeof value === "string")
        return acceptsText(plan, value, at, from, run, errors) && valid;
    return (typeof value !== "number" || !Number.isFinite(value) || acceptsNumber(plan, value, at, from, run, errors)) && valid;
}
// This function tells if `enum` has a value. A value with no value in it needs one look at a set.
function isInEnum(plan, value, run) {
    if (!isPart(value))
        return plan.enumPlain?.has(value) === true;
    spend(run, smallSteps(plan.enumDeep.length));
    return plan.enumDeep.some((item) => sameValue(run, item, value));
}
function acceptsText(plan, value, at, from, run, errors) {
    let valid = true;
    if (plan.minLength !== undefined && value.length < plan.minLength * 2) {
        spend(run, smallSteps(value.length));
        if (codePoints(value) < plan.minLength) {
            valid = false;
            if (refuse(run, errors, value, at, from, "minLength", `a text of ${counted(plan.minLength, "character")} or more`))
                return valid;
        }
    }
    if (plan.maxLength !== undefined && value.length > plan.maxLength) {
        spend(run, smallSteps(value.length));
        if (codePoints(value) > plan.maxLength) {
            valid = false;
            if (refuse(run, errors, value, at, from, "maxLength", `a text of ${counted(plan.maxLength, "character")} or fewer`))
                return valid;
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
function acceptsNumber(plan, value, at, from, run, errors) {
    let valid = true;
    // This function records one bad number. It gives `true` when the check stops.
    const bad = (keyword, expected) => {
        valid = false;
        return refuse(run, errors, value, at, from, keyword, expected);
    };
    if (plan.minimum !== undefined && value < plan.minimum && bad("minimum", `a number of ${plan.minimum} or more`))
        return false;
    if (plan.maximum !== undefined && value > plan.maximum && bad("maximum", `a number of ${plan.maximum} or less`))
        return false;
    if (plan.exclusiveMinimum !== undefined && value <= plan.exclusiveMinimum && bad("exclusiveMinimum", `a number more than ${plan.exclusiveMinimum}`))
        return false;
    if (plan.exclusiveMaximum !== undefined && value >= plan.exclusiveMaximum && bad("exclusiveMaximum", `a number less than ${plan.exclusiveMaximum}`))
        return false;
    if (plan.multipleOf !== undefined && !isMultiple(value, plan.multipleOf))
        bad("multipleOf", `a multiple of ${plan.multipleOf}`);
    return valid;
}
// The keywords of a list. This function gives `false` at once when the check stops.
function acceptsList(plan, items, at, from, run, errors, local) {
    let valid = acceptsCounts(plan, items, at, from, run, errors);
    if (!valid && isFull(run, errors))
        return false;
    const first = plan.prefixItems === undefined ? 0 : Math.min(plan.prefixItems.length, items.length);
    for (let index = 0; index < first; index++) {
        if (accepts(plan.prefixItems[index], items[index], { up: at, key: index }, stepOf(from, "prefixItems", index), run, errors, undefined))
            continue;
        if (isFull(run, errors))
            return false;
        valid = false;
    }
    if (local !== undefined)
        local.count = Math.max(local.count, first);
    if (plan.items !== undefined) {
        for (let index = plan.prefixItems?.length ?? 0; index < items.length; index++) {
            if (accepts(plan.items, items[index], { up: at, key: index }, stepOf(from, "items"), run, errors, undefined))
                continue;
            if (isFull(run, errors))
                return false;
            valid = false;
        }
        if (local !== undefined)
            local.all = true;
    }
    return (plan.contains === undefined || acceptsContains(plan, plan.contains, items, at, from, run, errors, local)) && valid;
}
function acceptsCounts(plan, items, at, from, run, errors) {
    let valid = true;
    if (plan.minItems !== undefined && items.length < plan.minItems) {
        valid = false;
        if (refuse(run, errors, items, at, from, "minItems", `${counted(plan.minItems, "item")} or more`))
            return valid;
    }
    if (plan.maxItems !== undefined && items.length > plan.maxItems) {
        valid = false;
        if (refuse(run, errors, items, at, from, "maxItems", `${counted(plan.maxItems, "item")} or fewer`))
            return valid;
    }
    if (plan.uniqueItems && !allDifferent(run, items)) {
        valid = false;
        refuse(run, errors, items, at, from, "uniqueItems", "items that are all different");
    }
    return valid;
}
function acceptsContains(plan, node, items, at, from, run, errors, local) {
    const loops = run.loops;
    let count = 0;
    for (let index = 0; index < items.length; index++) {
        if (!accepts(node, items[index], undefined, undefined, run, undefined, undefined))
            continue;
        count++;
        if (local !== undefined)
            (local.keys ??= new Set()).add(index);
    }
    if (run.loops !== loops) {
        refuse(run, errors, items, at, from, "contains", LOOP_WORDS);
        return false;
    }
    let valid = true;
    const least = plan.minContains ?? 1;
    if (count < least) {
        valid = false;
        if (refuse(run, errors, items, at, from, plan.minContains === undefined ? "contains" : "minContains", `${counted(least, "item")} or more that the schema of contains accepts`))
            return valid;
    }
    if (plan.maxContains !== undefined && count > plan.maxContains) {
        valid = false;
        refuse(run, errors, items, at, from, "maxContains", `${counted(plan.maxContains, "item")} or fewer that the schema of contains accepts`);
    }
    return valid;
}
// The keywords of a record, with no `dependentSchemas`. This function gives `false` at once when the check stops.
function acceptsRecord(plan, value, at, from, run, errors, local) {
    const keys = Object.keys(value);
    spend(run, smallSteps(keys.length));
    let valid = acceptsNames(plan, value, keys, at, from, run, errors);
    if ((!valid && isFull(run, errors)) || (plan.properties === undefined && plan.patternProperties === undefined && plan.additionalProperties === undefined))
        return valid;
    for (const key of keys) {
        const property = plan.properties?.get(key);
        if (property !== undefined && !accepts(property, value[key], { up: at, key }, stepOf(from, "properties", key), run, errors, undefined)) {
            if (isFull(run, errors))
                return false;
            valid = false;
        }
        const matched = plan.patternProperties === undefined ? 0 : acceptsPatterns(plan.patternProperties, value[key], key, at, from, run, errors);
        if (matched < 0) {
            if (isFull(run, errors))
                return false;
            valid = false;
        }
        if (property !== undefined || matched !== 0) {
            if (local !== undefined)
                (local.keys ??= new Set()).add(key);
        }
        else if (plan.additionalProperties !== undefined && !accepts(plan.additionalProperties, value[key], { up: at, key }, stepOf(from, "additionalProperties"), run, errors, undefined)) {
            if (isFull(run, errors))
                return false;
            valid = false;
        }
    }
    if (plan.additionalProperties !== undefined && local !== undefined)
        local.all = true;
    return valid;
}
// This function applies `patternProperties` to one field. It gives 0 when no pattern matches the name of the field, 1 when
// each schema of a pattern that matches accepts the field, and -1 when one of them refuses it.
function acceptsPatterns(patterns, value, key, at, from, run, errors) {
    let result = 0;
    for (let index = 0; index < patterns.length; index++) {
        const pattern = patterns[index];
        spend(run, 1);
        if (!matches(run, pattern[0], key))
            continue;
        if (accepts(pattern[1], value, { up: at, key }, stepOf(from, "patternProperties", pattern[2]), run, errors, undefined))
            result ||= 1;
        else {
            result = -1;
            if (isFull(run, errors))
                return result;
        }
    }
    return result;
}
function acceptsDependents(schemas, value, at, from, run, errors, local) {
    let valid = true;
    spend(run, smallSteps(schemas.length));
    for (const [key, node] of schemas) {
        if (!Object.hasOwn(value, key) || accepts(node, value, at, stepOf(from, "dependentSchemas", key), run, errors, local))
            continue;
        if (isFull(run, errors))
            return false;
        valid = false;
    }
    return valid;
}
// The keywords that read only the names of the fields.
function acceptsNames(plan, value, keys, at, from, run, errors) {
    let valid = true;
    // This function records one bad field. It gives `true` when the check stops.
    const bad = (keyword, expected, key) => {
        valid = false;
        return refuse(run, errors, value, at, from, keyword, expected, key);
    };
    if (plan.minProperties !== undefined && keys.length < plan.minProperties && bad("minProperties", `${counted(plan.minProperties, "field")} or more`))
        return false;
    if (plan.maxProperties !== undefined && keys.length > plan.maxProperties && bad("maxProperties", `${counted(plan.maxProperties, "field")} or fewer`))
        return false;
    if (plan.required !== undefined) {
        spend(run, smallSteps(plan.required.length));
        for (const name of plan.required)
            if (!Object.hasOwn(value, name) && bad("required", "a value", name))
                return false;
    }
    if (plan.dependentRequired !== undefined) {
        spend(run, smallSteps(plan.dependentRequired.length));
        for (const [key, names] of plan.dependentRequired) {
            if (!Object.hasOwn(value, key))
                continue;
            spend(run, smallSteps(names.length));
            for (const name of names)
                if (!Object.hasOwn(value, name) && bad("dependentRequired", `a value, because the field ${key} is present`, name))
                    return false;
        }
    }
    if (plan.propertyNames === undefined)
        return valid;
    for (const key of keys) {
        const before = errors?.length ?? 0;
        if (accepts(plan.propertyNames, key, { up: at, key }, stepOf(from, "propertyNames"), run, errors, undefined))
            continue;
        // The place of the error is the field, so its words tell that the name is bad, and not the value.
        for (let index = before; errors !== undefined && index < errors.length; index++) {
            const error = errors[index];
            errors[index] = { ...error, expected: `a field name: ${error.expected}` };
        }
        if (isFull(run, errors))
            return false;
        valid = false;
    }
    return valid;
}
function acceptsAllOf(nodes, value, at, from, run, errors, local) {
    let valid = true;
    for (let index = 0; index < nodes.length; index++) {
        if (accepts(nodes[index], value, at, stepOf(from, "allOf", index), run, errors, local))
            continue;
        if (isFull(run, errors))
            return false;
        valid = false;
    }
    return valid;
}
// The keywords `if`, `then` and `else`.
function acceptsChoice(plan, test, value, at, from, run, errors, local) {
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
function acceptsOneOf(nodes, word, value, at, from, run, errors, local) {
    const branch = [];
    const loops = run.loops;
    const collects = run.collects;
    // The errors of the last schema, when they come in the first pass.
    let ending;
    let count = 0;
    for (let pass = errors === undefined || local !== undefined || collects ? 2 : 1; pass <= 2 && count === 0; pass++) {
        run.collects = collects || pass === 2;
        for (let index = 0; index < nodes.length - (ending === undefined ? 0 : 1); index++) {
            if (pass === 1 && count === 0 && index === nodes.length - 1 && !isFull(run, errors)) {
                ending = [];
                if (accepts(nodes[index], value, at, stepOf(from, word, index), run, ending, undefined))
                    count++;
                // The errors before them come in the second pass, so these errors do not count until then.
                run.held = run.picks ? 0 : run.held - ending.length;
                break;
            }
            const list = pass === 1 || isFull(run, errors) ? undefined : branch;
            const accepted = accepts(nodes[index], value, at, list === undefined ? undefined : stepOf(from, word, index), run, list, local);
            // With the mode `picks`, each schema gives its first error, and `endOneOf` selects one of them.
            if (run.picks && list !== undefined)
                run.held = 0;
            if (!accepted)
                continue;
            count++;
            // With no annotations to collect, the first schema of `anyOf` that accepts the value ends the keyword.
            if (word === "anyOf" ? local === undefined : count === 2)
                break;
        }
    }
    run.collects = collects;
    for (let index = 0; count === 0 && ending !== undefined && index < ending.length && !isFull(run, errors); index++) {
        branch.push(ending[index]);
        if (!run.picks)
            run.held++;
    }
    if (word === "oneOf" && count === 1 && run.loops !== loops) {
        if (!run.picks)
            run.held -= branch.length;
        refuse(run, errors, value, at, from, word, LOOP_WORDS);
        return false;
    }
    return endOneOf(count, branch, word, value, at, from, run, errors);
}
// This function gives the result of `anyOf` or `oneOf` from the count of the schemas that accept the value.
function endOneOf(count, branch, word, value, at, from, run, errors) {
    const expected = word === "anyOf" ? "a value that a schema of anyOf accepts" : count === 0 ? "a value that one schema of oneOf accepts" : "a value that only one schema of oneOf accepts";
    if (run.picks) {
        const [first] = branch;
        if (count === 0 && errors !== undefined && first !== undefined) {
            hold(run, errors, pickedError(first, branch, expected));
            return false;
        }
    }
    else if (count === 0 && errors !== undefined)
        for (const error of branch)
            errors.push(error);
    else
        run.held -= branch.length;
    if (word === "anyOf" ? count > 0 : count === 1)
        return true;
    if (!isFull(run, errors))
        refuse(run, errors, value, at, from, word, expected);
    return false;
}
// The most characters of the joined words of some errors.
const MOST_JOINED_TEXT = 200;
// This function selects one error from the first error of each schema of `anyOf` or `oneOf`. The error with the longest path
// is from the schema that read the most of the value. Errors at the same place join their expected values, so the error
// names each permitted value, for example `string or null`. Words that are too long become `expected`.
function pickedError(first, branch, expected) {
    const deepest = branch.reduce((best, error) => (error.path.length > best.path.length ? error : best), first);
    const words = new Set(branch.filter(({ pointer }) => pointer === deepest.pointer).map((error) => error.expected));
    // A schema `false` permits no value, so it adds no words to the words of the other schemas.
    if (words.size > 1)
        words.delete("no value");
    const text = [...words].join(" or ");
    return { ...deepest, expected: text.length <= MOST_JOINED_TEXT || words.size === 1 ? text : expected };
}
// The keywords `unevaluatedItems` and `unevaluatedProperties`. `tried` has the fields and the items of the schemas that failed.
function acceptsRest(plan, value, at, from, run, errors, local, tried) {
    let valid = true;
    const word = Array.isArray(value) ? "unevaluatedItems" : "unevaluatedProperties";
    const node = plan[word];
    if (node === undefined || (word === "unevaluatedProperties" && !isRecord(value)))
        return true;
    const rest = local.all || tried?.all === true ? [] : restOf(value, run, local, tried);
    for (let index = 0; index < rest.length; index++) {
        const key = rest[index];
        if (accepts(node, value[key], { up: at, key }, stepOf(from, word), run, errors, undefined))
            continue;
        if (isFull(run, errors))
            return false;
        valid = false;
    }
    local.all = true;
    return valid;
}
// This function gives the indexes of a list, or the names of the fields of a record, that no schema examined.
function restOf(value, run, local, tried) {
    const isSeen = (key) => local.keys?.has(key) === true || tried?.keys?.has(key) === true;
    if (!Array.isArray(value)) {
        const keys = Object.keys(value);
        spend(run, smallSteps(keys.length));
        return keys.filter((key) => !isSeen(key));
    }
    spend(run, smallSteps(value.length));
    const rest = [];
    for (let index = Math.max(local.count, tried?.count ?? 0); index < value.length; index++)
        if (!isSeen(index))
            rest.push(index);
    return rest;
}
const LIMITS = ["maxDepth", "maxSteps", "maxErrors"];
const LIMIT_WORDS = { maxDepth: "level", maxSteps: "step", maxErrors: "error" };
// This function gives the limits of a call. An option with a bad value is a problem, because the options can come from a remote caller.
function limitsOf(options, problems) {
    const limits = { maxDepth: Infinity, maxSteps: Infinity, maxErrors: Infinity };
    const bad = (keyword, problem) => {
        problems.push({ document: "", pointer: "", keyword, problem });
    };
    for (const name of LIMITS) {
        // JSON writes `Infinity` as `null`, so `null` is a bad value and not an absent option.
        const value = options[name] === undefined ? Infinity : options[name];
        if (value === Infinity || (isCount(value) && value > 0))
            limits[name] = value;
        else
            bad(name, `the option ${name} is an integer of 1 or more, or Infinity`);
    }
    const { patterns = "any", values = "any", errors = "all", unknown = "ignore" } = options;
    if (!["any", "linear"].includes(patterns))
        bad("patterns", "the option patterns is any or linear");
    if (!["any", "json"].includes(values))
        bad("values", "the option values is any or json");
    if (!["all", "first"].includes(errors))
        bad("errors", "the option errors is all or first");
    if (!["ignore", "refuse"].includes(unknown))
        bad("unknown", "the option unknown is ignore or refuse");
    return limits;
}
// The error of a check that stopped at a limit. It is an error of the full value, so its path is the root.
function limitError(limit, value, expected) {
    return { path: [], expected, found: kindOf(value), pointer: "", keyword: limit, schemaPointer: "" };
}
// The checker with one error of each checker. `schemaDecoder` uses it. For `anyOf` and `oneOf`, it selects the best error.
const DECODER_CHECKERS = /* @__PURE__ */ new WeakMap();
function checkerOf(root, dynamics, limits, mode, json) {
    // The mode `all` looks for one error more than the limit, because a full list with no more errors is complete.
    const own = { ...limits, maxErrors: mode === "all" ? limits.maxErrors + 1 : 1 };
    return (value) => {
        const errors = [];
        const run = blankRun(dynamics, own, limits.maxSteps, mode === "picked");
        try {
            if ((!json || isJson(run, value, undefined, 1, errors)) && accepts(root, value, undefined, undefined, run, errors, undefined))
                return ok(value);
            if (errors.length > limits.maxErrors)
                throw new Stop("maxErrors");
        }
        catch (reason) {
            errors.length = Math.min(errors.length, limits.maxErrors);
            if (reason instanceof Stop)
                errors.push(limitError(reason.limit, value, `a check of ${counted(reason.most ?? limits[reason.limit], LIMIT_WORDS[reason.limit])} or fewer`));
            else if (isStackEnd(reason))
                errors.push(limitError("maxDepth", value, "a check with fewer levels, because the stack of the program is full"));
            else
                throw reason;
        }
        // A check that refuses a value has an error: each `false` of `accepts` with a list adds one.
        return err(errors);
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
export function schemaChecker(schema, options = {}) {
    const problems = [];
    const limits = limitsOf(options, problems);
    if (hasProblem(problems))
        return err(problems);
    const registry = {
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
    let root = true;
    try {
        root = readDocuments(registry, schema, options.schemas ?? {});
    }
    catch (reason) {
        if (!isStackEnd(reason))
            throw reason;
        problems.push({ document: "", pointer: "", keyword: "maxDepth", problem: "the schema has more levels than the stack of the program holds" });
    }
    if (problems.length > limits.maxErrors) {
        problems.length = limits.maxErrors;
        problems.push({ document: "", pointer: "", keyword: "maxErrors", problem: `the schema has more than ${counted(limits.maxErrors, "problem")}` });
    }
    if (hasProblem(problems))
        return err(problems);
    const checker = checkerOf(root, registry.dynamics, limits, options.errors ?? "all", registry.json);
    DECODER_CHECKERS.set(checker, checkerOf(root, registry.dynamics, limits, "picked", registry.json));
    return ok(checker);
}
const hasProblem = (problems) => problems.length > 0;
// The checkers that `cachedSchemaChecker` keeps: for each schema record, one for each record of options.
const CACHED_CHECKERS = /* @__PURE__ */ new WeakMap();
const NO_OPTIONS = {};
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
export function cachedSchemaChecker(schema, options = NO_OPTIONS) {
    if (!isRecord(schema))
        return schemaChecker(schema, options);
    let kept = CACHED_CHECKERS.get(schema);
    if (kept === undefined)
        CACHED_CHECKERS.set(schema, (kept = new WeakMap()));
    let result = kept.get(options);
    if (result === undefined)
        kept.set(options, (result = schemaChecker(schema, options)));
    return result;
}
// This function reads the schema and each document of the option `schemas`, and links their references.
function readDocuments(registry, schema, schemas) {
    registry.roots.set("", schema);
    const root = readSchema(registry, { raw: schema, base: "", document: "", pointer: "", depth: 1 });
    for (const [address, document] of Object.entries(schemas)) {
        const [text, fragment] = splitFragment(address);
        // A `$ref` has its target in the normal form, so the address needs the same form.
        const uri = resolveUri("", text);
        if (fragment !== "")
            registry.problems.push({ document: address, pointer: "", keyword: "schemas", problem: "the address of a document has no fragment" });
        else if (registry.roots.has(uri) && registry.roots.get(uri) !== document)
            registry.problems.push({ document: address, pointer: "", keyword: "$id", problem: `two schemas have the address ${uri}` });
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
export function schemaDecoder(checker) {
    const check = DECODER_CHECKERS.get(checker) ?? checker;
    return (value) => {
        const result = check(value);
        if (result.tag === "ok")
            return result;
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
export function checkSchema(schema, value, options = {}) {
    const checker = schemaChecker(schema, options);
    if (checker.tag === "err")
        return err({ tag: "schema", problems: checker.error });
    const result = checker.value(value);
    return result.tag === "ok" ? result : err({ tag: "value", errors: result.error });
}
//# sourceMappingURL=schema.js.map