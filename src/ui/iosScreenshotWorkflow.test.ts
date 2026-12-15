import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, SCREENSHOT WORKFLOW. Shape tests read the workflow text; the failure tests extract
// a step's own run block and execute that exact shell in a temporary folder with stub tools on PATH, so
// a missing Xcode, a failing idb version command and a failing boot script are proved to fail. All
// five captures are required, and the evidence is saved even when the gate fails. A stubbed step proves
// nothing about a real runner, a real idb, or a real capture.

const ROOT = join(__dirname, "..", "..");
const workflow = readFileSync(join(ROOT, ".github", "workflows", "ios-simulator-screenshots.yml"), "utf8");
const lines = workflow.split("\n");
const lineOf = (needle: string) => lines.findIndex((line) => line.includes(needle));

function step(title: string): string {
  const start = lines.findIndex((line) => line.trim() === `- name: ${title}`);
  expect(start, `no step named ${title}`).toBeGreaterThan(-1);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^      - name: /.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

/** The shell of one step's `run: |` block, dedented, exactly as the runner would receive it. */
function runScript(title: string): string {
  const body = step(title).split("\n");
  const start = body.findIndex((l) => l.trim() === "run: |");
  expect(start, `no run block in ${title}`).toBeGreaterThan(-1);
  const out: string[] = [];
  for (const line of body.slice(start + 1)) {
    if (line.trim() === "") {
      out.push("");
      continue;
    }
    if (!line.startsWith("          ")) break;
    out.push(line.slice(10));
  }
  return out.join("\n");
}

function runStep(title: string, cwd: string, env: Record<string, string> = {}) {
  const result = spawnSync("bash", ["-c", runScript(title)], {
    cwd,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, ...env },
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-shots-workflow-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A stub tool folder at the front of PATH. The step shell is real; only the named tools are stubs. */
function stubPath(dir: string, stubs: Record<string, string>, rest?: string): string {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  }
  return `${bin}:${rest ?? process.env.PATH ?? ""}`;
}

describe("the run asks for its build number", () => {
  it("requires the number and carries no stale default", () => {
    const input = workflow.slice(workflow.indexOf("build_number:"), workflow.indexOf("permissions:"));
    expect(input).toContain("required: true");
    expect(input).not.toContain("default:");
  });
});

describe("the swipe and accessibility tools exist before the long build", () => {
  it("installs and version checks idb in the workflow", () => {
    const install = step("Install the swipe and accessibility tools, and prove them");
    expect(install).toContain("meta/fb/idb");
    expect(install).toContain("idb --version");
    expect(install).toContain("idb_companion --version");
  });

  it("installs them before prebuild and before the build", () => {
    expect(lineOf("meta/fb/idb")).toBeLessThan(lineOf("expo prebuild --platform ios"));
    expect(lineOf("meta/fb/idb")).toBeLessThan(lineOf("-derivedDataPath"));
  });
});

describe("the iPhone only check reads the array", () => {
  it("runs the device family script instead of counting plist lines", () => {
    const identity = step("Confirm the built app identity, iPhone only");
    expect(identity).toContain("scripts/ios-device-family.ts");
    expect(identity).not.toContain("FAMILY_COUNT");
  });
});

describe("all five captures are required", () => {
  it("lists the scrolled Settings plan card and the scrolled paywall in the gate arguments", () => {
    const gate = step("Gate the captures and write the manifest");
    expect(gate).toContain(
      "01-first-launch,02-settings,02b-settings-plan,03-paywall-top,04-paywall-scrolled",
    );
    expect(gate).toContain("scripts/screenshot-gate.ts");
  });

  it("claims no store failure card and no proved screen before a real capture", () => {
    expect(workflow).not.toContain("shows its\n# store failure card and that is captured as it is");
    expect(workflow).not.toContain("captured as it is");
    expect(workflow).toContain("unproved until a real capture exists");
    expect(workflow).not.toContain("newest plain iPhone");
  });

  it("captures the accessibility tree beside every shot", () => {
    expect(step("Capture the real screens")).toContain("scripts/ios-simulator-shots.sh");
  });

  it("saves the images and the manifest even when the gate fails", () => {
    const save = step("Save the screenshots and the manifest");
    expect(save).toContain("if: always()");
    expect(save).toContain("labelleaf-simulator-screenshots");
    // The idb versions and the simulator record are in the artifact on success too.
    expect(save).toContain("${{ runner.temp }}/report/");
  });
});

describe("the build is from this exact source, with no signing", () => {
  it("builds Release for the iPhone simulator with signing off", () => {
    const build = step("Build Release for the simulator from this exact source");
    expect(build).toContain("-configuration Release");
    expect(build).toContain("CODE_SIGNING_ALLOWED=NO");
    expect(build).toContain("expected exactly one built app");
  });

  it("gates the bundle before the install", () => {
    expect(lineOf("ipa-bundle-gate.ts")).toBeLessThan(lineOf("bash scripts/ios-simulator-shots.sh"));
  });
});

describe("the Xcode selection plain message is reachable here too", () => {
  const TITLE = "Select newest stable Xcode on the image";
  const stubs = {
    ls: 'if [ -n "${FAKE_XCODES:-}" ]; then printf "%s\\n" $FAKE_XCODES; else exit 1; fi',
    sudo: 'printf "%s\\n" "$*" >> "$SUDO_LOG"',
    xcodebuild: 'echo "Xcode 27.0"; echo "Build version FAKE"',
  };

  it("executed: no matching Xcode prints the plain message and exits non-zero", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, stubs),
        FAKE_XCODES: "/Applications/Xcode_27_beta.app",
        SUDO_LOG: join(dir, "sudo.log"),
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("No stable Xcode install found on this image");
    });
  });

  it("executed: a match selects the newest stable install", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, stubs),
        FAKE_XCODES: "/Applications/Xcode_26.1.app /Applications/Xcode_27.2.app",
        SUDO_LOG: join(dir, "sudo.log"),
      });
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(join(dir, "sudo.log"), "utf8")).toContain(
        "xcode-select -s /Applications/Xcode_27.2.app/Contents/Developer",
      );
    });
  });
});

describe("idb versions are fatal and recorded before the build", () => {
  const TITLE = "Install the swipe and accessibility tools, and prove them";
  const ok = {
    brew: "exit 0",
    idb: 'echo "1.1.7-fake"',
    idb_companion: 'echo "1.1.7-companion-fake"',
  };

  it("executed: the exact versions and paths land in the report, unpinned said plainly", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, ok),
        RUNNER_TEMP: join(dir, "runner"),
      });
      expect(result.status, result.stderr).toBe(0);
      const record = readFileSync(join(dir, "runner", "report", "idb-versions.txt"), "utf8");
      expect(record).toContain("idb version: 1.1.7-fake");
      expect(record).toContain("idb_companion version: 1.1.7-companion-fake");
      expect(record).toContain(join(dir, "bin", "idb"));
      expect(record).toContain("pinned: no");
      expect(record).toContain("trusted as a whole");
    });
  });

  it("executed: a failing idb version command fails the step", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, { ...ok, idb: "exit 5" }),
        RUNNER_TEMP: join(dir, "runner"),
      });
      expect(result.status).not.toBe(0);
    });
  });

  it("executed: a failing companion version command fails the step", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, { ...ok, idb_companion: "exit 6" }),
        RUNNER_TEMP: join(dir, "runner"),
      });
      expect(result.status).not.toBe(0);
    });
  });

  it("executed: an empty version fails the step", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, { ...ok, idb: "exit 0" }),
        RUNNER_TEMP: join(dir, "runner"),
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("empty version or path");
    });
  });

  it("executed: missing idb fails closed before the long build", () => {
    inTemp((dir) => {
      // Only brew is stubbed, and the rest of PATH holds no idb.
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, { brew: "exit 0" }, "/usr/bin:/bin"),
        RUNNER_TEMP: join(dir, "runner"),
      });
      expect(result.status).not.toBe(0);
    });
  });
});

describe("the boot pipeline cannot hide a failing boot script", () => {
  const TITLE = "Create and boot one fresh iPhone simulator";

  it("executed: a boot script that exits non-zero fails the step, tail or no tail", () => {
    inTemp((dir) => {
      mkdirSync(join(dir, "scripts"), { recursive: true });
      writeFileSync(join(dir, "scripts", "ios-simulator-boot.sh"), "echo FAKE-UDID\nexit 9\n");
      const result = runStep(TITLE, dir, {
        RUNNER_TEMP: join(dir, "runner"),
        SHOT_DEVICE_NAME: "LabelLeaf Shots",
        GITHUB_ENV: join(dir, "env.txt"),
      });
      expect(result.status).toBe(9);
    });
  });

  it("executed: the simulator record is shown and the UDID is exported", () => {
    inTemp((dir) => {
      mkdirSync(join(dir, "scripts"), { recursive: true });
      writeFileSync(
        join(dir, "scripts", "ios-simulator-boot.sh"),
        'printf "device type: FAKE-TYPE\\nruntime: FAKE-RUNTIME\\n" > "$2"\necho FAKE-UDID\n',
      );
      const result = runStep(TITLE, dir, {
        RUNNER_TEMP: join(dir, "runner"),
        SHOT_DEVICE_NAME: "LabelLeaf Shots",
        GITHUB_ENV: join(dir, "env.txt"),
      });
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("device type: FAKE-TYPE");
      expect(readFileSync(join(dir, "env.txt"), "utf8")).toContain("SIM_UDID=FAKE-UDID");
      expect(readFileSync(join(dir, "runner", "report", "simulator.txt"), "utf8")).toContain(
        "runtime: FAKE-RUNTIME",
      );
    });
  });
});

describe("repair3 workflow counts and direct build number", () => {
  it("executed: two workspaces fail the simulator build before xcodebuild", () => {
    inTemp((dir) => {
      mkdirSync(join(dir, "ios", "LabelLeaf.xcworkspace"), { recursive: true });
      mkdirSync(join(dir, "ios", "Other.xcworkspace"), { recursive: true });
      const result = runStep("Build Release for the simulator from this exact source", dir, {
        PATH: stubPath(dir, { xcodebuild: "echo should not run; exit 9" }),
        RUNNER_TEMP: join(dir, "runner"),
        SIM_UDID: "STUB",
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("expected one generated Xcode workspace, found 2");
    });
  });

  it("cross checks the input directly against app.json, not only through prebuild", () => {
    const identity = step("Confirm the built app identity, iPhone only");
    expect(identity).toContain("require('./app.json').expo.ios.buildNumber");
    expect(identity).toContain("does not match ios.buildNumber");
    expect(identity).toContain('test "$BUILD" = "$BUILD_NUMBER"');
  });
});
