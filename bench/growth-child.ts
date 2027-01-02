/** The child of the growth check: it times one case at each size in one process, and prints one JSON line with the times. */
import { timeArm } from "@mark1russell7/rigor-bench";
import { GROWTH_CASES, PLANTED_ID, planted } from "./growth-cases.ts";

const [id = "", ...sizes] = process.argv.slice(2);
const growthCase = id === PLANTED_ID ? planted : GROWTH_CASES[id];
if (growthCase === undefined) throw new Error(`no growth case has the id "${id}"`);
process.stdout.write(`${JSON.stringify(sizes.map((size) => ({ size: Number(size), value: timeArm(growthCase(Number(size)), { samples: 9 }).ms })))}\n`);
