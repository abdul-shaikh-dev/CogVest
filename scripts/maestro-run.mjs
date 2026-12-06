import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { flowReportName, parseJunitReport, planBatches } from "./maestro-batches.mjs";

const defaultFlows = [
  "e2e/smoke-launch.yaml",
  "e2e/navigation.yaml",
  "e2e/dashboard-valuation-basis.yaml",
  "e2e/add-trade.yaml",
  "e2e/add-holding-lookup.yaml",
  "e2e/add-holding-back.yaml",
  "e2e/add-holding-manual-semantics.yaml",
  "e2e/add-holding-pending-valuation.yaml",
  "e2e/add-holding-unknown-date.yaml",
  "e2e/add-holding-edited-quote.yaml",
  "e2e/add-holding-asset-switch.yaml",
  "e2e/add-holding-asset-class.yaml",
  "e2e/add-holding-review-hierarchy.yaml",
  "e2e/quick-portfolio-setup.yaml",
  "e2e/sell-quote-context.yaml",
  "e2e/holdings-csv-import.yaml",
  "e2e/transactions-csv-import.yaml",
  "e2e/cas-native-import.yaml",
  "e2e/cas-native-fresh-portfolio.yaml",
  "e2e/zerodha-tradebook-import.yaml",
  "e2e/import-file-picker.yaml",
  "e2e/import-file-share.yaml",
  "e2e/import-file-pdf-choice.yaml",
  "e2e/futures-manual-wallet.yaml",
  "e2e/futures-draft-protection.yaml",
  "e2e/futures-timestamp-evidence.yaml",
  "e2e/futures-cash-funding.yaml",
  "e2e/investing-cash-migration.yaml",
  "e2e/epf-persistence.yaml",
  "e2e/epf-reporting.yaml",
  "e2e/fixed-deposits.yaml",
  "e2e/epf-accounts.yaml",
  "e2e/epf-entries.yaml",
  "e2e/epf-claim-transfer.yaml",
  "e2e/epf-passbook-import.yaml",
  "e2e/epf-corrections.yaml",
  "e2e/epf-matrix.yaml",
  "e2e/epf-progress-empty.yaml",
  "e2e/epf-year-summary.yaml",
  "e2e/holdings.yaml",
  "e2e/holdings-list-first.yaml",
  "e2e/holdings-list-first-layout.yaml",
  "e2e/holdings-filter-sort.yaml",
  "e2e/ppf-account.yaml",
  "e2e/ppf-history-fallback.yaml",
  "e2e/ppf-csv-merge.yaml",
  "e2e/opening-position-correction.yaml",
  "e2e/trade-correction.yaml",
  "e2e/bulk-transaction-delete.yaml",
  "e2e/asset-correction.yaml",
  "e2e/capital-gains.yaml",
  "e2e/depository-check.yaml",
  "e2e/cash.yaml",
  "e2e/cash-entry-focus.yaml",
  "e2e/funded-buy-cash.yaml",
  "e2e/record-purchase.yaml",
  "e2e/payouts.yaml",
  "e2e/xirr-holding.yaml",
  "e2e/xirr-whole.yaml",
  "e2e/xirr-start-earliest.yaml",
  "e2e/payout-coverage.yaml",
  "e2e/snapshot-review.yaml",
  "e2e/progress-chart-range.yaml",
  "e2e/progress-chart-month-navigation.yaml",
  "e2e/progress-snapshot-history.yaml",
  "e2e/progress-snapshot-drift.yaml",
  "e2e/progress-fix-all-months.yaml",
  "e2e/value-masking.yaml",
  "e2e/minimal-mode.yaml",
  "e2e/insight-details.yaml",
  "e2e/holding-duration.yaml",
  "e2e/contextual-nudges.yaml",
  "e2e/persistence.yaml",
  "e2e/backup-roundtrip.yaml",
  "e2e/backup-protected.yaml",
  "e2e/backup-reminder.yaml",
  "e2e/auto-backup.yaml",
  "e2e/family-summary.yaml",
  "e2e/privacy-settings.yaml",
  "e2e/app-lock-unavailable.yaml",
  "e2e/settings-preference-hierarchy.yaml",
  "e2e/shared-ui-hierarchy.yaml",
  "e2e/workflow-exit-navigation.yaml",
  "e2e/savings-goals.yaml",
  "e2e/sector-suggestions.yaml",
  "e2e/allocation-targets.yaml",
  "e2e/sip-templates.yaml",
  "e2e/benchmark-xirr.yaml",
  "e2e/dashboard-value-chart.yaml",
  "e2e/todays-change.yaml",
  "e2e/error-log.yaml",
];

// One flow per primary journey, each asserting stored results. Run it for every
// change to UI or e2e/; run the full default list weekly and before a release gate.
const smokeFlows = [
  "e2e/smoke-launch.yaml",
  "e2e/navigation.yaml",
  "e2e/add-holding-lookup.yaml",
  "e2e/record-purchase.yaml",
  "e2e/payouts.yaml",
  "e2e/xirr-holding.yaml",
  "e2e/cash.yaml",
  "e2e/trade-correction.yaml",
  "e2e/holdings-csv-import.yaml",
  "e2e/epf-accounts.yaml",
  "e2e/ppf-account.yaml",
  "e2e/progress-snapshot-history.yaml",
  "e2e/value-masking.yaml",
  "e2e/persistence.yaml",
  "e2e/backup-roundtrip.yaml",
  "e2e/family-summary.yaml",
];
const smokeBudgetMs = 15 * 60 * 1000;

function candidateNames(command) {
  if (process.platform !== "win32") {
    return [command];
  }

  return [`${command}.exe`, `${command}.cmd`, `${command}.bat`, command];
}

function findExecutable(command) {
  const delimiter = process.platform === "win32" ? ";" : ":";
  const pathValue = [process.env.PATH, process.env.Path, process.env.path]
    .filter(Boolean)
    .join(delimiter);

  for (const directory of pathValue.split(delimiter)) {
    for (const candidate of candidateNames(command)) {
      const fullPath = join(directory, candidate);
      if (existsSync(fullPath)) {
        return fullPath;
      }
    }
  }

  return null;
}

function run(command, args = []) {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(command)) {
    return spawnSync(command, args, {
      encoding: "utf8",
      shell: true,
      stdio: "inherit",
    });
  }

  return spawnSync(command, args, {
    encoding: "utf8",
    stdio: "inherit",
  });
}

const maestroPath = findExecutable("maestro");
if (!maestroPath) {
  console.log("FAIL maestro not found");
  console.log("Run `npm run maestro:check` for install guidance.");
  process.exit(1);
}

// Flows declare `appId: ${APP_ID}` and open `${SCHEME}://` links. COGVEST_APP_ID
// picks the debug app served by Metro (default) or the local E2E build, which has
// its own scheme so both can be installed; see docs/testing/e2e-build-variant.md.
const debugAppId = "com.abdulshaikh.cogvest";
const e2eAppId = "com.abdulshaikh.cogvest.e2e";
const appId = process.env.COGVEST_APP_ID ?? debugAppId;
if (appId !== debugAppId && appId !== e2eAppId) {
  console.log(`FAIL COGVEST_APP_ID must be ${debugAppId} or ${e2eAppId}, not ${appId}`);
  process.exit(1);
}
const scheme = appId === e2eAppId ? "cogvest-e2e" : "cogvest";
console.log(`Target app: ${appId} (${scheme}://)`);

// Device guard: a run never picks a device by itself. With several attached
// (the emulator plus a phone), ANDROID_SERIAL must name the one to test.
const guardAdbPath = findExecutable("adb");
const deviceTimeoutMs = 20_000;
function attachedDevices() {
  const result = spawnSync(guardAdbPath, ["devices"], { encoding: "utf8", timeout: deviceTimeoutMs });
  if (result.status !== 0) return null;
  return result.stdout.split(/\r?\n/u).slice(1)
    .map((line) => line.trim().split(/\s+/u))
    .filter(([serial, state]) => serial && state === "device")
    .map(([serial]) => serial);
}
if (guardAdbPath) {
  const devices = attachedDevices();
  const serial = process.env.ANDROID_SERIAL;
  if (!devices) {
    console.log("FAIL adb devices did not answer; check the adb server and the device");
    process.exit(1);
  }
  if (!serial && devices.length > 1) {
    console.log(`FAIL several devices attached (${devices.join(", ")}); set ANDROID_SERIAL to the one to test`);
    process.exit(1);
  }
  if (serial && !devices.includes(serial)) {
    console.log(`FAIL ANDROID_SERIAL ${serial} is not attached (attached: ${devices.join(", ") || "none"})`);
    process.exit(1);
  }
  console.log(`Target device: ${serial ?? devices[0] ?? "none attached"}`);
}

/** Whether the device still answers a shell command; a frozen emulator hangs Maestro. */
function deviceResponds() {
  if (!guardAdbPath) return true;
  const result = spawnSync(guardAdbPath, ["shell", "getprop", "sys.boot_completed"], { encoding: "utf8", timeout: deviceTimeoutMs });
  return result.status === 0 && result.stdout.trim() === "1";
}

// A flow that prints nothing for this long is stopped: Maestro can wait forever
// on a frozen device (a driver call that never returns).
const stallMs = Number(process.env.MAESTRO_STALL_MINUTES ?? 5) * 60 * 1000;

const isSmoke = process.argv.includes("--smoke");
const requestedFlows = process.argv.slice(2).filter((arg) => arg !== "--smoke");
const flows = requestedFlows.length > 0 ? requestedFlows : isSmoke ? smokeFlows : defaultFlows;
const holdingsCsvFlow = "e2e/holdings-csv-import.yaml";
const holdingsCsvFixture = "e2e/fixtures/holdings-import-v1.csv";
const transactionsCsvFlow = "e2e/transactions-csv-import.yaml";
const transactionsCsvFixture = "e2e/fixtures/transactions-import-v1.csv";
const casNativeFlow = "e2e/cas-native-import.yaml";
const casNativeFreshPortfolioFlow = "e2e/cas-native-fresh-portfolio.yaml";
const epfPassbookImportFlow = "e2e/epf-passbook-import.yaml";
const zerodhaTradebookFlow = "e2e/zerodha-tradebook-import.yaml";
const backupRoundtripFlow = "e2e/backup-roundtrip.yaml";
const backupProtectedFlow = "e2e/backup-protected.yaml";
const backupReminderFlow = "e2e/backup-reminder.yaml";
const autoBackupFlow = "e2e/auto-backup.yaml";
const familySummaryFlow = "e2e/family-summary.yaml";
// The flow exports into this shared folder and restores from it; see #671.
const backupQaFolder = "/sdcard/Documents/CogVest-QA";
const zerodhaTradebookFixtures = [
  "e2e/fixtures/zerodha-tradebook-2024.csv",
  "e2e/fixtures/zerodha-tradebook-2025.csv",
];

function pushFixture(adbPath, fixture) {
  if (!existsSync(fixture)) return `fixture not found: ${fixture}`;
  const fileName = fixture.split(/[\\/]/u).at(-1);
  const destination = `/sdcard/Download/${fileName}`;
  const push = run(adbPath, ["push", fixture, destination]);
  if (push.status !== 0) return `unable to copy ${fileName} to Android Downloads`;
  // adb push keeps the host file's date, and the picker lists newest first:
  // date the fixture now so later fixtures cannot push it below the fold.
  const touch = run(adbPath, ["shell", "touch", destination]);
  if (touch.status !== 0) return `unable to date ${fileName} in Android Downloads`;
  const scan = run(adbPath, [
    "shell",
    "am",
    "broadcast",
    "-a",
    "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
    "-d",
    `file://${destination}`,
  ]);
  if (scan.status !== 0) return `unable to register ${fileName} with Android`;
  return null;
}

for (const flow of flows) {
  if (!existsSync(flow)) {
    console.log(`FAIL flow not found: ${flow}`);
    process.exit(1);
  }
}

// Android 15+ blocks network for apps behind another activity, such as the
// system file picker. A debug build then loses its Metro Fast Refresh socket and
// shows a warning banner over bottom-of-screen actions. Allowlisting the app
// from background network restrictions keeps that socket open; it does not
// change app behaviour under test and is reset by reinstalling the app. The E2E
// build bundles its JavaScript, so it has no socket and is not allowlisted.
const allowlistAdbPath = appId === debugAppId ? findExecutable("adb") : null;
if (allowlistAdbPath) {
  const allowlist = run(allowlistAdbPath, [
    "shell",
    "dumpsys",
    "deviceidle",
    "whitelist",
    `+${debugAppId}`,
  ]);
  if (allowlist.status !== 0) {
    console.log("WARN unable to exempt CogVest from background network restrictions");
  }
}

const backupFolderFlows = new Set([backupRoundtripFlow, backupProtectedFlow, backupReminderFlow, autoBackupFlow, familySummaryFlow]);

/** The files a flow picks through the system picker, if any. */
function flowFixtures(normalized) {
  return {
    [holdingsCsvFlow]: [holdingsCsvFixture],
    [transactionsCsvFlow]: [transactionsCsvFixture],
    [zerodhaTradebookFlow]: zerodhaTradebookFixtures,
    ["e2e/ppf-csv-merge.yaml"]: ["e2e/fixtures/ppf-merge.csv"],
    // The test-only Kinfile import key (#966).
    [familySummaryFlow]: ["e2e/fixtures/kinfile-import-key.test.txt"],
    ["e2e/import-file-picker.yaml"]: [transactionsCsvFixture],
    ["e2e/import-file-share.yaml"]: ["e2e/fixtures/ppf-merge.csv"],
    ["e2e/import-file-pdf-choice.yaml"]: ["e2e/fixtures/cas-native-synthetic.pdf"],
    [casNativeFlow]: ["e2e/fixtures/cas-native-synthetic.pdf"],
    [casNativeFreshPortfolioFlow]: ["e2e/fixtures/cas-native-synthetic.pdf"],
    [epfPassbookImportFlow]: [
      "e2e/fixtures/epf-passbook-old-2021.pdf",
      "e2e/fixtures/epf-passbook-old-2022.pdf",
      "e2e/fixtures/epf-passbook-new-2022.pdf",
    ],
  }[normalized];
}

/** Whether a flow needs device setup right before it, so it starts its own Maestro session. */
function needsSetup(flow) {
  const normalized = flow.replaceAll("\\", "/");
  return backupFolderFlows.has(normalized) || flowFixtures(normalized) !== undefined;
}

/** Copies the files a flow picks through the system picker; returns a setup error. */
function prepareFlow(flow) {
  const normalized = flow.replaceAll("\\", "/");
  if (backupFolderFlows.has(normalized)) {
    // Start from an empty folder so earlier runs' backups never accumulate.
    const adbPath = findExecutable("adb");
    if (!adbPath) return "adb not found";
    const folder = run(adbPath, ["shell", `rm -rf ${backupQaFolder} && mkdir -p ${backupQaFolder}`]);
    if (folder.status !== 0) return `unable to prepare ${backupQaFolder}`;
  }
  const fixtures = flowFixtures(normalized);
  if (!fixtures) return null;
  const adbPath = findExecutable("adb");
  if (!adbPath) return "adb not found";
  if (normalized === holdingsCsvFlow) {
    // The flow saves the template into Documents, and each run adds a numbered
    // copy. Android stops numbering after 32 copies, so the save then fails.
    const templates = run(adbPath, [
      "shell",
      "rm -f /sdcard/Documents/cogvest-holdings-v1*.csv",
    ]);
    if (templates.status !== 0) {
      return "unable to remove earlier CSV templates from Android Documents";
    }
  }
  for (const fixture of fixtures) {
    const error = pushFixture(adbPath, fixture);
    if (error) return error;
  }
  return null;
}

/**
 * Runs a batch of flows in one Maestro session, streaming its output live.
 * Returns the output (to name a failing step) and the JUnit report, which
 * gives each flow's result and time.
 */
function runMaestro(batch) {
  const outputArgs = process.env.MAESTRO_TEST_OUTPUT_DIR
    ? [`--test-output-dir=${process.env.MAESTRO_TEST_OUTPUT_DIR}`]
    : [];
  // With several devices attached, ANDROID_SERIAL picks one: adb reads it
  // directly, and Maestro needs it passed as --device.
  const deviceArgs = process.env.ANDROID_SERIAL ? ["--device", process.env.ANDROID_SERIAL] : [];
  const reportDir = mkdtempSync(join(tmpdir(), "cogvest-maestro-"));
  const reportPath = join(reportDir, "report.xml");
  const readReport = () => {
    try {
      return parseJunitReport(readFileSync(reportPath, "utf8"));
    } catch {
      return [];
    } finally {
      rmSync(reportDir, { force: true, recursive: true });
    }
  };
  const flow = batch.join(" ");
  return new Promise((resolve) => {
    let output = "";
    let lastOutputAt = Date.now();
    let stalled = false;
    const child = spawn(maestroPath, [
      ...deviceArgs, "test", "-e", `APP_ID=${appId}`, "-e", `SCHEME=${scheme}`, ...batch,
      "--format", "junit", "--output", reportPath, ...outputArgs,
    ], {
      shell: process.platform === "win32" && /\.(cmd|bat)$/iu.test(maestroPath),
      stdio: ["inherit", "pipe", "pipe"],
    });
    const collect = (stream, target) => stream.on("data", (chunk) => {
      target.write(chunk);
      output += chunk.toString();
      lastOutputAt = Date.now();
    });
    const watchdog = setInterval(() => {
      if (Date.now() - lastOutputAt < stallMs) return;
      stalled = true;
      clearInterval(watchdog);
      console.log(`\nSTALL no Maestro output for ${Math.round(stallMs / 60000)} min; stopping ${flow}`);
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else child.kill("SIGKILL");
    }, 5_000);
    collect(child.stdout, process.stdout);
    collect(child.stderr, process.stderr);
    child.on("error", (error) => {
      clearInterval(watchdog);
      resolve({ output: error.message, report: readReport(), stalled, status: 1 });
    });
    child.on("close", (status) => {
      clearInterval(watchdog);
      resolve({
        output: stalled ? `${output}\nstalled: no output for ${Math.round(stallMs / 60000)} min` : output,
        report: readReport(),
        stalled,
        status: stalled ? 1 : status ?? 1,
      });
    });
  });
}

function failingStep(output) {
  const lines = output
    .replace(/\u001b\[[0-9;]*m/gu, "")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    lines.findLast((line) => /FAILED/u.test(line)) ??
    lines.findLast((line) => /error|not found|timeout/iu.test(line)) ??
    "see Maestro output above"
  );
}

function formatDuration(ms) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

const results = [];
const suiteStart = Date.now();
let deviceLost = false;
// Consecutive flows share one Maestro session; a flow that needs device setup
// starts a new one, right after its setup (#905).
for (const planned of planBatches(flows, needsSetup)) {
  if (deviceLost || !deviceResponds()) {
    // Later flows would only hang on the same device; stop and say so.
    deviceLost = true;
    for (const flow of planned) {
      results.push({ flow, passed: false, durationMs: 0, step: "not run: the device stopped responding; restart it and rerun" });
    }
    continue;
  }
  let batch = planned;
  const setupError = prepareFlow(batch[0]);
  if (setupError) {
    console.log(`FAIL setup for ${batch[0]}: ${setupError}`);
    results.push({ flow: batch[0], passed: false, durationMs: 0, step: `setup: ${setupError}` });
    batch = batch.slice(1);
    if (batch.length === 0) continue;
  }
  const batchStart = Date.now();
  console.log(`RUN maestro test ${batch.join(" ")}`);
  const { output, report, stalled, status } = await runMaestro(batch);
  if (stalled && !deviceResponds()) {
    deviceLost = true;
    console.log("FAIL the device stopped responding; the remaining flows are skipped");
  }
  const byName = new Map(report.map((entry) => [entry.name, entry]));
  for (const flow of batch) {
    const reported = byName.get(flowReportName(flow));
    let result;
    if (reported) {
      result = {
        flow,
        passed: reported.passed,
        durationMs: reported.seconds === null ? 0 : reported.seconds * 1000,
        step: reported.passed ? "" : reported.failure ?? failingStep(output),
      };
    } else if (batch.length === 1 && report.length === 0 && !stalled) {
      // No report at all for a single flow: fall back to Maestro's exit status.
      result = { flow, passed: status === 0, durationMs: Date.now() - batchStart, step: status === 0 ? "" : failingStep(output) };
    } else {
      result = { flow, passed: false, durationMs: 0, step: stalled ? "not finished: Maestro stopped responding" : `no result from Maestro: ${failingStep(output)}` };
    }
    if (!result.passed) console.log(`FAIL Maestro flow failed: ${flow}`);
    results.push(result);
  }
}

const totalMs = Date.now() - suiteStart;
const failures = results.filter((result) => !result.passed);
console.log("");
console.log(`SUMMARY ${isSmoke && requestedFlows.length === 0 ? "smoke" : "Maestro"} run: ${results.length - failures.length} passed, ${failures.length} failed, ${formatDuration(totalMs)}`);
for (const result of results) {
  console.log(`${result.passed ? "PASS" : "FAIL"} ${formatDuration(result.durationMs).padStart(7)}  ${result.flow}${result.passed ? "" : `\n       ${result.step}`}`);
}
console.log("Flow times are Maestro's own; the total also counts session start-up and setup.");
if (isSmoke && requestedFlows.length === 0 && totalMs > smokeBudgetMs) {
  console.log(`WARN smoke tier took ${formatDuration(totalMs)}, over its ${formatDuration(smokeBudgetMs)} budget`);
}
if (failures.length > 0) process.exit(1);

console.log("DONE Maestro local E2E flows complete");
