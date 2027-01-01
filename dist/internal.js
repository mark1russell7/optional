/**
 * The small functions that the entries `/read` and `/schema` share. The package does not export this file.
 */
/**
 * This function makes the regular expression of a pattern of JSON Schema. It tries the Unicode mode first, as the
 * specification recommends. A pattern that only the old mode reads, for example `\-`, gets the old mode. A bad pattern
 * throws the `SyntaxError` of the Unicode mode.
 */
export function regexOf(source) {
    try {
        return new RegExp(source, "u");
    }
    catch (reason) {
        try {
            return new RegExp(source);
        }
        catch {
            throw reason;
        }
    }
}
/** This function gives a count with its word, for example `1 item` and `2 items`. */
export const counted = (count, word) => `${count} ${count === 1 ? word : `${word}s`}`;
//# sourceMappingURL=internal.js.map