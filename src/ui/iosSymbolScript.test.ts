import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// The symbol script's tool runner must fail closed. A failing nm read as empty output would
// leave no undefined symbols, so the check would clear a build it never read.

const SCRIPT = join(__dirname, "..", "..", "scripts", "check_ipa_symbols.py");

function runHelper(command: string) {
  const code = [
    "import importlib.util, sys",
    `spec = importlib.util.spec_from_file_location("symbols", ${JSON.stringify(SCRIPT)})`,
    "mod = importlib.util.module_from_spec(spec)",
    "spec.loader.exec_module(mod)",
    `sys.stdout.write(mod.run(${command}))`,
  ].join("\n");
  return spawnSync("python3", ["-c", code], { encoding: "utf8", timeout: 60_000 });
}

describe("the symbol script tool runner", () => {
  it("executed: a tool that exits non-zero fails closed, never empty output", () => {
    const result = runHelper("['python3', '-c', 'import sys; sys.exit(7)']");
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("FAIL CLOSED");
  });

  it("executed: a tool that succeeds returns its output", () => {
    const result = runHelper("['python3', '-c', 'print(\"symbols\")']");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("symbols");
  });
});
