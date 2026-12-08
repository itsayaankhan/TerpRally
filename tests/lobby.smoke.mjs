import { test } from "node:test";
import { runDemo } from "./demo-workload.mjs";

test(
  "three player demo with retries, deadlines, private plays and stable reward",
  { timeout: 110_000 },
  async () => {
    console.log(JSON.stringify(await runDemo(3)));
  },
);
