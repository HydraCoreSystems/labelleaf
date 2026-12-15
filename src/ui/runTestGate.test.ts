import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, TEST GATE. These tests run the real script the workflows run. Flagged seam,
// plainly: `npx` itself is stubbed through a temporary folder at the front of PATH, so the script's
// own written out `npx tsc --noEmit` and `npx vitest run` meet a stub that can fail. The production
// path has no command replacement hook: TYPECHECK_CMD and TEST_CMD are ignored, and two fixtures
// below prove an override neither saves a failing gate nor breaks a passing one. The workflows pass
// no test only argument and set no such PATH.

const SCRIPT = join(__dirname, "..", "..", "scripts", "run-test-gate.sh");

const NPX = `#!/usr/bin/env bash
case "\${1:-}" in
  tsc)
    echo "typecheck-ran $*"
    exit "\${STUB_TYPECHECK_STATUS:-0}"
    ;;
  vitest)
    echo "tests-ran $*"
    exit "\${STUB_TEST_STATUS:-0}"
    ;;
  *)
    echo "unexpected npx call: $*" >&2
    exit 9
    ;;
esac
`;

interface Options {
  typecheckStatus?: number;
  testStatus?: number;
  env?: Record<string, string>;
  /** Runs before the script, with the report folder path and the temporary root. */
  prepare?: (out: string, dir: string) => void;
  /** Point the step summary at a directory, so its write must fail. */
  stepSummaryAsDir?: boolean;
}

function run(options: Options = {}) {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-gate-"));
  const out = join(dir, "report");
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "npx"), NPX, { mode: 0o755 });
  options.prepare?.(out, dir);
  const stepSummary = join(dir, "step-summary.md");
  if (options.stepSummaryAsDir) {
    mkdirSync(stepSummary, { recursive: true });
  }
  const result = spawnSync("bash", [SCRIPT, out], {
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      STUB_TYPECHECK_STATUS: String(options.typecheckStatus ?? 0),
      STUB_TEST_STATUS: String(options.testStatus ?? 0),
      GITHUB_STEP_SUMMARY: stepSummary,
      ...options.env,
    },
  });
  const read = (path: string) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return "";
    }
  };
  const files = {
    typecheck: read(join(out, "typecheck.txt")),
    tests: read(join(out, "tests.txt")),
    gate: read(join(out, "tests-gate.txt")),
    summary: read(join(out, "tests-summary.md")),
    stepSummary: options.stepSummaryAsDir ? "" : read(stepSummary),
  };
  try {
    chmodSync(out, 0o755);
  } catch {
    // The report path may be a file or absent in the write failure fixtures.
  }
  rmSync(dir, { recursive: true, force: true });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "", files };
}

describe("the test gate really gates", () => {
  it("passes only when the typecheck and the tests both pass", () => {
    const result = run();
    expect(result.status, result.stderr).toBe(0);
    expect(result.files.gate).toContain("typecheck exit 0, test suite exit 0");
  });

  it("fails the step when the typecheck fails, even though the tests pass", () => {
    const result = run({ typecheckStatus: 1 });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("typecheck exit: 1");
    expect(result.stdout).toContain("tests exit: 0");
  });

  it("fails the step when the tests fail, even though the typecheck passes", () => {
    const result = run({ testStatus: 1 });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("typecheck exit: 0");
    expect(result.stdout).toContain("tests exit: 1");
  });

  it("fails the step when both fail", () => {
    expect(run({ typecheckStatus: 1, testStatus: 1 }).status).toBe(1);
  });

  it("keeps the raw output in the log, both text files, the summary and the step summary", () => {
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("typecheck-ran tsc --noEmit");
    expect(result.stdout).toContain("tests-ran vitest run");
    expect(result.files.typecheck).toContain("typecheck-ran tsc --noEmit");
    expect(result.files.tests).toContain("tests-ran vitest run");
    expect(result.files.summary).toContain("typecheck-ran");
    expect(result.files.summary).toContain("tests-ran");
    expect(result.files.stepSummary).toContain("typecheck-ran");
    expect(result.files.stepSummary).toContain("tests-ran");
  });

  it("refuses to run without a report folder", () => {
    expect(spawnSync("bash", [SCRIPT], { encoding: "utf8", timeout: 60_000 }).status).toBe(2);
  });
});

describe("no environment value can replace the real commands", () => {
  it("a passing fake override does not save a failing real command", () => {
    const result = run({
      typecheckStatus: 1,
      env: { TYPECHECK_CMD: "true", TEST_CMD: "true" },
    });
    expect(result.status).toBe(1);
    // The written out commands ran, not the fakes.
    expect(result.files.typecheck).toContain("typecheck-ran tsc --noEmit");
    expect(result.files.tests).toContain("tests-ran vitest run");
  });

  it("a failing fake override does not break a passing gate", () => {
    const result = run({ env: { TYPECHECK_CMD: "false", TEST_CMD: "false" } });
    expect(result.status, result.stderr).toBe(0);
    expect(result.files.typecheck).toContain("typecheck-ran tsc --noEmit");
  });
});

describe("every write after the two commands is fatal", () => {
  it("an unwritable report folder fails", () => {
    const result = run({
      prepare: (out) => {
        // Read only, and its two text paths are directories, so the writes fail even for a
        // user the permission bits do not stop.
        mkdirSync(join(out, "typecheck.txt"), { recursive: true });
        mkdirSync(join(out, "tests.txt"), { recursive: true });
        chmodSync(out, 0o555);
      },
    });
    expect(result.status).not.toBe(0);
  });

  it("a report path that is a file, not a folder, fails", () => {
    const result = run({ prepare: (out) => writeFileSync(out, "not a folder\n") });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("cannot be created");
  });

  it("a summary write failure fails even when both commands passed", () => {
    const result = run({
      prepare: (out) => mkdirSync(join(out, "tests-summary.md"), { recursive: true }),
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("tests-summary.md could not be written");
  });

  it("a gate file write failure fails even when both commands passed", () => {
    const result = run({
      prepare: (out) => mkdirSync(join(out, "tests-gate.txt"), { recursive: true }),
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("tests-gate.txt could not be written");
  });

  it("a step summary write failure fails even when both commands passed", () => {
    const result = run({ stepSummaryAsDir: true });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("step summary could not be written");
  });
});
