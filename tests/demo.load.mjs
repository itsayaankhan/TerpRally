import { runDemo } from "./demo-workload.mjs";

for (const raw of process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["10", "30", "45"]) {
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 1 || count > 60)
    throw new Error("Choose a local workload of 1–60 players.");
  console.log(JSON.stringify(await runDemo(count)));
}
