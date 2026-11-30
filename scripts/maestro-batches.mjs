// Pure helpers for scripts/maestro-run.mjs (#905). The runner starts one
// Maestro session per batch of flows instead of one per flow, which saves the
// JVM and driver start-up (about five seconds) for every flow after the first.

/**
 * Splits flows into consecutive batches. A flow that needs device setup first
 * (files pushed, a folder emptied) starts a new batch, so its setup runs right
 * before it, as it did when each flow ran alone. The order never changes.
 */
export function planBatches(flows, needsSetup) {
  const batches = [];
  for (const flow of flows) {
    if (batches.length === 0 || needsSetup(flow)) batches.push([flow]);
    else batches.at(-1).push(flow);
  }
  return batches;
}

/** The name Maestro reports for a flow: its file name without `.yaml`. */
export function flowReportName(flow) {
  return flow.replaceAll("\\", "/").split("/").at(-1).replace(/\.ya?ml$/u, "");
}

const decodeXml = (text) => text
  .replace(/&lt;/gu, "<")
  .replace(/&gt;/gu, ">")
  .replace(/&quot;/gu, "\"")
  .replace(/&apos;/gu, "'")
  .replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&amp;/gu, "&");

function attribute(tag, name) {
  const match = new RegExp(`\\s${name}="([^"]*)"`, "u").exec(tag);
  return match ? decodeXml(match[1]) : undefined;
}

/**
 * Reads Maestro's JUnit report into { name, passed, seconds, failure } per
 * flow. Returns an empty list for a missing or unreadable report.
 */
export function parseJunitReport(xml) {
  if (typeof xml !== "string") return [];
  const cases = [];
  const pattern = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/gu;
  for (const match of xml.matchAll(pattern)) {
    const tag = match[1];
    const body = match[3] ?? "";
    const name = attribute(tag, "name");
    if (!name) continue;
    const status = attribute(tag, "status");
    const failureMatch = /<(failure|error)\b[^>]*?(?:\/>|>([\s\S]*?)<\/\1>)/u.exec(body);
    const failure = failureMatch ? decodeXml((failureMatch[2] ?? "").trim()) || "failed" : undefined;
    const seconds = Number(attribute(tag, "time"));
    cases.push({
      name,
      passed: status === "SUCCESS" && failure === undefined,
      seconds: Number.isFinite(seconds) ? seconds : null,
      failure,
    });
  }
  return cases;
}
