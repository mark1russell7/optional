/**
 * The Optional and the Result of the family. An optional is a value that is present (`Some`) or absent (`None`).
 * `fromSentinel` and `toSentinel` convert between this form and a sentinel form.
 *
 * A result is a value (`Ok`) or an error (`Err`). `fromOptional` and `toOptional` convert between the two.
 * A validation is a value (`Valid`) or all errors (`Invalid`). `collectResults` makes it from a list of results.
 */
/** The one absent value. */
export const none = Object.freeze({ tag: "none" });
/** This function wraps a present value. */
export const some = (value) => ({ tag: "some", value });
/** This function tells if an optional is absent. */
export const isNone = (o) => o.tag === "none";
/** This function tells if an optional is present. */
export const isSome = (o) => o.tag === "some";
/** This function applies `f` to a present value. An absent value stays absent. */
export const map = (o, f) => (isSome(o) ? some(f(o.value)) : none);
/** This function applies `f`, which gives an optional, to a present value. An absent value stays absent. */
export const flatMap = (o, f) => (isSome(o) ? f(o.value) : none);
export function filter(o, p) {
    return isSome(o) && p(o.value) ? o : none;
}
/**
 * This function joins two optionals. Two present values become the present value of `join`. With one present value, the
 * result is that optional. With no present value, the result is `none`.
 *
 * When `join` is associative, this join is associative too, and `none` is its identity.
 */
export const joinOptionals = (a, b, join) => isNone(a) ? b : isNone(b) ? a : some(join(a.value, b.value));
/** This function gives the present value, or `undefined`. */
export const unwrap = (o) => (isSome(o) ? o.value : undefined);
/** This function gives the present value, or `fallback`. */
export const getOr = (o, fallback) => (isSome(o) ? o.value : fallback);
/** This function wraps a value, and gives `none` for `null` and `undefined`. */
export const fromNullable = (value) => (value === null || value === undefined ? none : some(value));
/**
 * This function changes a value of the sentinel form into an optional. In the sentinel form, the value `sentinel`
 * means "absent", for example a symbol `NotFound`. The sentinel `NaN` is equal to `NaN`, and `0` is equal to `-0`.
 */
export const fromSentinel = (value, sentinel) => (value === sentinel || Object.is(value, sentinel) ? none : some(value));
/** This function changes an optional into the sentinel form: an absent value becomes `sentinel`. */
export const toSentinel = (o, sentinel) => (isSome(o) ? o.value : sentinel);
/** This function wraps a value of a step that succeeded. */
export const ok = (value) => ({ tag: "ok", value });
/** This function wraps the error of a step that failed. */
export const err = (error) => ({ tag: "err", error });
/** This function tells if a result is a value. */
export const isOk = (r) => r.tag === "ok";
/** This function tells if a result is an error. */
export const isErr = (r) => r.tag === "err";
/** This function applies `f` to a value. An error stays the same. */
export const mapResult = (r, f) => (isOk(r) ? ok(f(r.value)) : r);
/** This function applies `f` to an error. A value stays the same. */
export const mapErr = (r, f) => (isErr(r) ? err(f(r.error)) : r);
/** This function applies `f`, which gives a result, to a value. An error stays the same. */
export const flatMapResult = (r, f) => (isOk(r) ? f(r.value) : r);
/** This function gives the value, or `fallback` for an error. */
export const getOkOr = (r, fallback) => (isOk(r) ? r.value : fallback);
export function tryCatch(f, onError) {
    try {
        return ok(f());
    }
    catch (thrown) {
        return err(onError === undefined ? thrown : onError(thrown));
    }
}
export async function tryCatchAsync(f, onError) {
    try {
        return ok(await f());
    }
    catch (thrown) {
        return err(onError === undefined ? thrown : onError(thrown));
    }
}
/** This function changes an optional into a result: a present value becomes `ok`, and `none` becomes `err(error)`. */
export const fromOptional = (o, error) => (isSome(o) ? ok(o.value) : err(error));
/** This function changes a result into an optional: a value becomes `some`, and an error becomes `none`. */
export const toOptional = (r) => (isOk(r) ? some(r.value) : none);
/** This function wraps the value of a check that found no error. */
export const valid = (value) => ({ tag: "valid", value });
/** This function wraps the errors of a check. There is one error or more. For a list of errors, use `invalidOf`. */
export const invalid = (...errors) => ({ tag: "invalid", errors });
/**
 * This function wraps a list of errors. The list has one error or more, and it has no limit of its length. The engine
 * limits the count of the arguments of `invalid`.
 */
export const invalidOf = (errors) => ({ tag: "invalid", errors });
/** This function tells if a validation is a value. */
export const isValid = (v) => v.tag === "valid";
/** This function applies `f` to a value. The errors stay the same. */
export const mapValidation = (v, f) => (isValid(v) ? valid(f(v.value)) : v);
/**
 * This function joins two validations. Two values become the value of `join`. Otherwise, the result has the errors of `a`
 * and then the errors of `b`.
 *
 * Each join copies the two lists of errors. Thus the cost of a fold over a list grows with the square of the count of
 * errors. Use `collectResults` for a list: it makes one list of errors.
 */
export const joinValidations = (a, b, join) => {
    if (isValid(a))
        return isValid(b) ? valid(join(a.value, b.value)) : b;
    return isValid(b) ? a : { tag: "invalid", errors: [...a.errors, ...b.errors] };
};
const hasOne = (list) => list.length > 0;
/** This function gives the values of a list of results. When one result or more is an error, it gives all errors in the order of the list. */
export const collectResults = (results) => {
    const values = [];
    const errors = [];
    for (const result of results) {
        if (isOk(result))
            values.push(result.value);
        else
            errors.push(result.error);
    }
    return hasOne(errors) ? invalidOf(errors) : valid(values);
};
/** This function changes a result into a validation: a value becomes `valid`, and an error becomes `invalid`. */
export const fromResult = (r) => (isOk(r) ? valid(r.value) : invalid(r.error));
/** This function changes a validation into a result, and keeps all errors. */
export const toResult = (v) => (isValid(v) ? ok(v.value) : err(v.errors));
//# sourceMappingURL=index.js.map