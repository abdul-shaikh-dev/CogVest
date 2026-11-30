export {};

declare const require: (id: string) => unknown;
const { spawnSync } = require("node:child_process") as {
  spawnSync: (
    command: string,
    args: string[],
    options: { encoding: "utf8"; input?: string },
  ) => { status: number | null; stdout: string; stderr: string };
};

// The helpers are an ES module; run them in Node rather than through Jest's transform.
function call<T>(expression: string, input: unknown): T {
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import * as batches from "./scripts/maestro-batches.mjs"; let source = ""; for await (const chunk of process.stdin) source += chunk; const input = JSON.parse(source); console.log(JSON.stringify(${expression}));`,
    ],
    { encoding: "utf8", input: JSON.stringify(input) },
  );
  expect(result.stderr).toBe("");
  return JSON.parse(result.stdout) as T;
}

describe("Maestro batches (#905)", () => {
  it("keeps the order and starts a new session at each flow that needs setup", () => {
    const flows = ["e2e/a.yaml", "e2e/b.yaml", "e2e/csv.yaml", "e2e/c.yaml", "e2e/backup.yaml"];
    const planned = call<string[][]>(
      "batches.planBatches(input.flows, (flow) => input.setup.includes(flow))",
      { flows, setup: ["e2e/csv.yaml", "e2e/backup.yaml"] },
    );
    expect(planned).toEqual([["e2e/a.yaml", "e2e/b.yaml"], ["e2e/csv.yaml", "e2e/c.yaml"], ["e2e/backup.yaml"]]);
    expect(call<string[][]>("batches.planBatches(input, () => true)", ["e2e/x.yaml"])).toEqual([["e2e/x.yaml"]]);
    expect(call<string[][]>("batches.planBatches(input, () => false)", [])).toEqual([]);
  });

  it("names a flow as Maestro reports it", () => {
    expect(call<string[]>("input.map(batches.flowReportName)", ["e2e/cash.yaml", "e2e\\nested\\epf-accounts.yaml"]))
      .toEqual(["cash", "epf-accounts"]);
  });

  it("reads each flow's result, time and failure from the JUnit report", () => {
    const xml = `<?xml version='1.0' encoding='UTF-8'?>
<testsuites>
  <testsuite name="Test Suite" tests="3" failures="1" time="45.0">
    <testcase id="cash" name="cash" classname="cash" time="40.0" status="ERROR">
      <failure>Assertion is false: &quot;Balance &amp; total&quot; is visible</failure>
    </testcase>
    <testcase id="smoke-launch" name="smoke-launch" classname="smoke-launch" time="5.0" status="SUCCESS"/>
    <testcase id="odd" name="odd" classname="odd" time="x" status="SUCCESS"><error/></testcase>
  </testsuite>
</testsuites>`;
    expect(call("batches.parseJunitReport(input)", xml)).toEqual([
      { name: "cash", passed: false, seconds: 40, failure: "Assertion is false: \"Balance & total\" is visible" },
      { name: "smoke-launch", passed: true, seconds: 5 },
      { name: "odd", passed: false, seconds: null, failure: "failed" },
    ]);
    expect(call("batches.parseJunitReport(input)", "not xml")).toEqual([]);
  });
});
