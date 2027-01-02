// The logic of the live decoder of the home page: the read of a feed from a JSON text. It has no DOM, so a test examines it
// in Node.
import { flatMapResult, mapErr, mapResult, tryCatch, type Result } from "@mark1russell7/optional";
import { checkFields, decodeArray, decodeFields, decodeText, decodeTime, pathText, type DecodeError } from "@mark1russell7/optional/read";

/** The code of the decoder, as the page shows it. */
export const DECODER_CODE = `const item = decodeFields({ id: decodeText, sent: decodeTime });
const feed = checkFields({ title: decodeText, items: decodeArray(item) });`;

/** The start text of the page: one field of it has a bad value, and one field is absent. */
export const DECODER_SAMPLE = `{
  "items": [
    { "id": "a", "sent": "2026-11-18T10:00:00Z" },
    { "id": "b", "sent": "Nov 18" }
  ]
}`;

const item = decodeFields({ id: decodeText, sent: decodeTime });
const feed = checkFields({ title: decodeText, items: decodeArray(item) });

const lineOf = ({ path, expected, found }: DecodeError): string => `${pathText(path)}: expected ${expected}, found ${found}`;

const timeText = (time: number | undefined): string => (time === undefined ? "no time" : new Date(time).toISOString());

/** This function gives one line for the value of a feed, or one line for each bad field of the text. */
export function readFeed(text: string): Result<string, readonly string[]> {
  const parsed = mapErr(tryCatch(() => JSON.parse(text) as unknown), (reason): readonly string[] => [`not JSON: ${reason instanceof Error ? reason.message : String(reason)}`]);
  return flatMapResult(parsed, (value) => mapResult(mapErr(feed(value), (errors) => errors.map(lineOf)), ({ title, items }) => `${title}: ${items.length} item(s), the last one at ${timeText(items.at(-1)?.sent)}`));
}
