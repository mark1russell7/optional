/**
 * The growth check of the package: `node bench/growth-gate.ts`, from the root of the repository. In each case, the time for 10 times
 * more items is less than 30 times the time. A linear cost grows 10 times, and a cost that grows as the square grows 100 times.
 *
 * Each process times both sizes, so a slow computer changes both times and not their ratio. The planted case grows as the square, and
 * the check must read it as `beyond`. Run the check in CI only: a time from a shared computer tells nothing.
 */
import { fileURLToPath } from "node:url";
import { type GrowthRound, growthVerdict } from "@mark1russell7/rigor-bench";
import { startProcess } from "@mark1russell7/rigor-bench/fresh";
import { GROWTH_CASES, PLANTED_ID } from "./growth-cases.ts";

const SIZES = [1000, 10_000];
// The interval of the median has the level 0.95 with 6 processes or more.
const PROCESSES = 6;
const MAX_GROWTH = 30;
const CHILD = fileURLToPath(new URL("growth-child.ts", import.meta.url));

/** This function gives the times of one case from fresh processes. Each process is one job of the verdict. */
async function roundsOf(id: string): Promise<GrowthRound[]> {
  const rounds: GrowthRound[] = [];
  for (let at = 1; at <= PROCESSES; at++) {
    const child = await startProcess([process.execPath, CHILD, id, ...SIZES.map(String)], { timeoutMs: 60_000, maxBuffer: 1_000_000 });
    if (child.code !== 0) throw new Error(`the child of "${id}" stopped with the code ${child.code}: ${child.error ?? child.stderr}`);
    const times = JSON.parse(child.stdout) as Omit<GrowthRound, "job">[];
    rounds.push(...times.map((time) => ({ job: `process-${at}`, ...time })));
  }
  return rounds;
}

let failed = false;
for (const id of [...Object.keys(GROWTH_CASES), PLANTED_ID]) {
  const verdict = growthVerdict(await roundsOf(id), { maxGrowth: MAX_GROWTH });
  const good = verdict.outcome === (id === PLANTED_ID ? "beyond" : "within");
  failed ||= !good;
  const steps = verdict.steps.map((step) => `${step.median.toFixed(1)} times (${step.low.toFixed(1)} to ${step.high.toFixed(1)})`).join(", ");
  process.stdout.write(`${good ? "pass" : "FAIL"}  ${verdict.outcome}  ${steps}  ${id}\n`);
}
process.exitCode = failed ? 1 : 0;
