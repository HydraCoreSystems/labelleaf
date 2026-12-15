import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, BUILD WORKFLOW. Shape tests read the workflow text; the failure propagation tests
// extract a step's own run block and execute that exact shell in a temporary folder with stub tools on
// PATH, so a missing IPA, a failing pipeline head, a missing package and a missing Xcode are proved to
// fail, not merely to be mentioned. Nothing here builds, signs, dispatches or uploads, and a stubbed
// step proves nothing about a real runner.

const ROOT = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), "utf8");
const workflow = read(".github", "workflows", "ios-build.yml");
const lines = workflow.split("\n");

/** One `- name:` step, from its title to the next step. Fails the test if the step is missing. */
function step(title: string): string {
  const start = lines.findIndex((l) => l.trim() === `- name: ${title}`);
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

const lineOf = (needle: string) => lines.findIndex((l) => l.includes(needle));

/** The store build number input block. `build_number:` is a suffix of `store_build_number:`, so the end
 * is the next `build_number:` after this key. */
function storeInput(): string {
  const start = workflow.indexOf("store_build_number:");
  const next = workflow.indexOf("build_number:", start + "store_build_number:".length);
  return workflow.slice(start, next);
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
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-build-workflow-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A stub tool folder at the front of PATH. The step shell is real; only the named tools are stubs. */
function stubPath(dir: string, stubs: Record<string, string>): string {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  }
  return `${bin}:${process.env.PATH ?? ""}`;
}

describe("the store build number is an input, never a written fact", () => {
  it("asks for it and makes it required", () => {
    const block = storeInput();
    expect(block).toContain("required: true");
    expect(block).toContain("App Store Connect");
  });

  it("carries no default build number for the store side, so no number is assumed", () => {
    const block = storeInput();
    expect(block).not.toContain("default:");
  });

  it("runs the source check with that exact input before prebuild", () => {
    const guard = step("Guard the store build number and the source (fail closed)");
    expect(guard).toContain('bash scripts/ios-source-verify.sh "$STORE_BUILD_NUMBER"');
    expect(guard).toContain('STORE_BUILD_NUMBER: ${{ inputs.store_build_number }}');
    expect(lineOf("ios-source-verify.sh")).toBeLessThan(lineOf("expo prebuild --platform ios"));
  });

  it("refuses a store number that is not a whole number", () => {
    expect(step("Guard the store build number and the source (fail closed)")).toContain("*[!0-9]*");
  });
});

describe("tests and typecheck gate the build before prebuild", () => {
  it("runs the executable gate, not a brace compound piped to tee", () => {
    const tests = step("Typecheck and the full test suite, before prebuild");
    expect(tests).toContain("bash scripts/run-test-gate.sh");
    // A compound that feeds a pipeline ignores errexit, so a failing command there is hidden.
    expect(tests).not.toContain("| tee");
    expect(tests).not.toContain("npx tsc --noEmit");
  });

  it("runs that gate before prebuild", () => {
    expect(lineOf("run-test-gate.sh")).toBeGreaterThan(-1);
    expect(lineOf("run-test-gate.sh")).toBeLessThan(lineOf("expo prebuild --platform ios"));
  });

  it("runs the same gate in the screenshot workflow", () => {
    expect(read(".github", "workflows", "ios-simulator-screenshots.yml")).toContain("scripts/run-test-gate.sh");
  });
});

describe("signing is scoped to the app target configurations", () => {
  it("leaves no profile specifier or signing style on a command line", () => {
    expect(workflow).not.toContain("PROVISIONING_PROFILE_SPECIFIER");
    const archive = step("Archive");
    expect(archive).not.toContain("CODE_SIGN_STYLE");
    expect(archive).not.toContain("DEVELOPMENT_TEAM");
    expect(archive).not.toContain("CODE_SIGN_IDENTITY");
    expect(archive).toContain("OTHER_CODE_SIGN_FLAGS");
  });

  it("sets the profile, style, identity and team through the script after prebuild", () => {
    const scope = step("Scope manual signing to the app target configurations only");
    expect(scope).toContain("scripts/ios-signing-scope.ts");
    expect(scope).toContain('--bundle-id "$BUNDLE_ID"');
    expect(scope).toContain('--profile "$PROFILE_NAME"');
    expect(scope).toContain('--team "$TEAM_ID"');
    expect(scope).toContain("project.pbxproj");
    expect(lineOf("ios-signing-scope.ts")).toBeGreaterThan(lineOf("expo prebuild --platform ios"));
    expect(lineOf("ios-signing-scope.ts")).toBeLessThan(lineOf("xcodebuild archive"));
  });

  it("fails closed when there is not exactly one generated project", () => {
    expect(step("Scope manual signing to the app target configurations only")).toContain("expected one generated Xcode project");
  });
});

describe("the finished IPA is gated and kept", () => {
  it("keeps the Xcode gate, the build number match, the identity check and the symbol gate", () => {
    expect(workflow).toContain("expo-modules-jsi needs Xcode 27 or newer");
    expect(workflow).toContain("does not match ios.buildNumber");
    expect(step("Confirm finished IPA identity")).toContain('test "$ACTUAL_BUILD" = "$BUILD_NUMBER"');
    expect(step("Symbol check on the finished IPA (gate)")).toContain("check_ipa_symbols.py");
  });

  it("asserts exactly one embedded JavaScript bundle", () => {
    const bundle = step("Assert exactly one nonempty embedded JavaScript bundle");
    expect(bundle).toContain("scripts/ipa-bundle-gate.ts");
    expect(bundle).toContain('"$IPA_PATH"');
  });

  it("refuses an export that leaves anything but one IPA", () => {
    const exported = step("Export IPA");
    expect(exported).toContain("expected exactly one exported IPA");
    expect(exported).toContain('if [ "$IPA_COUNT" != "1" ]');
  });

  it("saves the exact IPA with the reports and the hashes when upload is off", () => {
    const artifact = step("Save the exact IPA with its reports and hashes");
    expect(artifact).toContain("if: success()");
    expect(artifact).toContain("LabelLeaf.ipa");
    expect(artifact).toContain("report/");
    expect(artifact).toContain("if-no-files-found: error");
    expect(step("Write the hash file beside the IPA")).toContain("shasum -a 256 LabelLeaf.ipa");
    expect(step("Write the hash file beside the IPA")).toContain("report/typecheck.txt");
  });

  it("uploads only when the upload input is true", () => {
    expect(step("Upload to App Store Connect")).toContain("if: inputs.upload");
    expect(workflow).toMatch(/upload:\n\s+description:[\s\S]*?default: false/);
  });

  it("adds no secret and no console step", () => {
    const used = new Set([...workflow.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]));
    expect([...used].sort()).toEqual([
      "ASC_API_KEY_P8_BASE64",
      "ASC_ISSUER_ID",
      "ASC_KEY_ID",
      "DIST_CERT_P12_BASE64",
      "DIST_CERT_PASSWORD",
    ]);
  });
});

describe("the archive line and its comment agree", () => {
  it("names the keychain flag in both and carries none of the four scoped settings", () => {
    const archive = step("Archive");
    const comments = archive
      .split("\n")
      .filter((l) => l.trim().startsWith("#"))
      .join("\n");
    const commands = archive
      .split("\n")
      .filter((l) => !l.trim().startsWith("#"))
      .join("\n");
    expect(comments).toContain("OTHER_CODE_SIGN_FLAGS");
    expect(comments).toContain("temporary keychain");
    expect(comments).not.toContain("No signing settings on this command line");
    expect(commands).toContain('OTHER_CODE_SIGN_FLAGS="--keychain $KEYCHAIN_PATH"');
    for (const key of [
      "PROVISIONING_PROFILE_SPECIFIER",
      "CODE_SIGN_STYLE",
      "DEVELOPMENT_TEAM",
      "CODE_SIGN_IDENTITY",
    ]) {
      expect(commands, key).not.toContain(key);
    }
    // Four scoped keys, and the exposure stated plainly instead of denied.
    expect(comments).toContain("four scoped signing settings");
    expect(comments).toContain("profile name and the team id do appear");
  });
});

describe("the build number is required with no stale default", () => {
  it("carries no default in the build_number input block", () => {
    const start = workflow.indexOf("\n      build_number:");
    const block = workflow.slice(start, workflow.indexOf("\n      upload:", start));
    expect(block).toContain("required: true");
    expect(block).not.toContain("default:");
  });

  it("executed: a build number disagreeing with app.json fails the step", () => {
    inTemp((dir) => {
      writeFileSync(
        join(dir, "app.json"),
        JSON.stringify({ expo: { ios: { buildNumber: "2" } } }),
      );
      const result = runStep("Set build number from workflow input", dir, { BUILD_NUMBER: "3" });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("does not match ios.buildNumber 2 in app.json");
    });
  });
});

describe("the Xcode selection plain message is reachable", () => {
  const TITLE = "Select newest stable Xcode on the image";
  const stubs = {
    ls: 'if [ -n "${FAKE_XCODES:-}" ]; then printf "%s\\n" $FAKE_XCODES; else exit 1; fi',
    sudo: 'printf "%s\\n" "$*" >> "$SUDO_LOG"',
    xcodebuild: 'echo "${FAKE_VERSION_LINE:-Xcode 27.0}"; echo "Build version FAKE"',
  };

  it("executed: no Xcode at all prints the plain message and exits non-zero", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, stubs),
        FAKE_XCODES: "",
        SUDO_LOG: join(dir, "sudo.log"),
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("No stable Xcode install found on this image");
    });
  });

  it("executed: only a beta install prints the plain message and exits non-zero", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, stubs),
        FAKE_XCODES: "/Applications/Xcode_27_beta.app",
        SUDO_LOG: join(dir, "sudo.log"),
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("No stable Xcode install found on this image");
    });
  });

  it("executed: a match selects the newest stable install, not the beta", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, stubs),
        FAKE_XCODES:
          "/Applications/Xcode_26.1.app /Applications/Xcode_27.2.app /Applications/Xcode_28_beta.app",
        SUDO_LOG: join(dir, "sudo.log"),
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      });
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(join(dir, "sudo.log"), "utf8")).toContain(
        "xcode-select -s /Applications/Xcode_27.2.app/Contents/Developer",
      );
      expect(readFileSync(join(dir, "summary.md"), "utf8")).toContain("Xcode_27.2.app");
    });
  });

  it("executed: an unreadable Xcode version fails closed instead of skipping the floor test", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, {
        PATH: stubPath(dir, stubs),
        FAKE_XCODES: "/Applications/Xcode_27.2.app",
        FAKE_VERSION_LINE: "something else entirely",
        SUDO_LOG: join(dir, "sudo.log"),
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("could not read the Xcode major version");
    });
  });
});

describe("the Expo alignment block reads every version as its own assignment", () => {
  const TITLE = "Record Expo package alignment";
  const PINNED: Record<string, string> = {
    expo: "58.0.23",
    "expo-modules-core": "58.0.30",
    "expo-modules-jsi": "58.0.1",
    "expo-file-system": "58.0.13",
    "react-native": "0.88.1",
  };

  function project(dir: string, versions: Record<string, string>, raw: Record<string, string> = {}) {
    for (const [name, version] of Object.entries(versions)) {
      mkdirSync(join(dir, "node_modules", name), { recursive: true });
      writeFileSync(join(dir, "node_modules", name, "package.json"), raw[name] ?? JSON.stringify({ version }));
    }
    return {
      // The reports only install check exits 3 in every fixture, on purpose.
      PATH: stubPath(dir, { npx: 'echo "install check ran"; exit 3' }),
      RUNNER_TEMP: join(dir, "runner"),
      GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
    };
  }

  it("executed: asserted packages at their pins pass, report only lines say report only", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, project(dir, { ...PINNED, expo: "58.0.99" }));
      expect(result.status, result.stderr).toBe(0);
      const out = readFileSync(join(dir, "runner", "report", "expo-versions.txt"), "utf8");
      expect(out).toContain("58.0.99 (report only)");
      expect(out).toMatch(/expo-modules-jsi\s+58\.0\.1 \(report only\)/);
      expect(out).toMatch(/expo-file-system\s+58\.0\.13 \(report only\)/);
      expect(out).toContain("(asserted: 58.0.30)");
      expect(out).toContain("(asserted: 0.88.1)");
      expect(out).toContain("report only, intentional");
      expect(out).toContain("(exit 3)");
    });
  });

  it("executed: a missing package fails the step", () => {
    inTemp((dir) => {
      const versions = { ...PINNED };
      delete versions["expo-file-system"];
      expect(runStep(TITLE, dir, project(dir, versions)).status).not.toBe(0);
    });
  });

  it("executed: a package.json with no version fails, report only packages included", () => {
    inTemp((dir) => {
      const env = project(dir, PINNED, { expo: "{}" });
      const result = runStep(TITLE, dir, env);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("no plain version");
    });
    inTemp((dir) => {
      expect(runStep(TITLE, dir, project(dir, PINNED, { "expo-file-system": '{"version": 3}' })).status).not.toBe(0);
    });
  });

  it("executed: a node version read that exits non-zero fails the step", () => {
    inTemp((dir) => {
      const env = project(dir, PINNED, { expo: "{not json" });
      expect(runStep(TITLE, dir, env).status).not.toBe(0);
    });
  });

  it("executed: drift on either asserted package fails the step", () => {
    const drifts: Record<string, string>[] = [{ "react-native": "0.88.0" }, { "expo-modules-core": "58.0.29" }];
    for (const drift of drifts) {
      inTemp((dir) => {
        const result = runStep(TITLE, dir, project(dir, { ...PINNED, ...drift }));
        expect(result.status).toBe(1);
        expect(result.stderr).toContain("expected the pinned");
      });
    }
  });
});

describe("the hash step cannot mask a missing IPA", () => {
  const TITLE = "Write the hash file beside the IPA";
  const REPORTS = [
    "expo-versions.txt",
    "identity.txt",
    "bundle-check.txt",
    "symbol-check.txt",
    "source-check.txt",
    "typecheck.txt",
    "tests.txt",
    "tests-summary.md",
    "tests-gate.txt",
    "signing-scope.txt",
    "signing-scope.log",
    "device-family.txt",
  ];

  function fixture(dir: string, opts: { ipa?: string | null; omit?: string } = {}) {
    mkdirSync(join(dir, "report"), { recursive: true });
    for (const name of REPORTS) {
      if (name !== opts.omit) writeFileSync(join(dir, "report", name), `${name} contents\n`);
    }
    if (opts.ipa !== null) writeFileSync(join(dir, "LabelLeaf.ipa"), opts.ipa ?? "fake ipa bytes\n");
    // Repair17: the hash step binds the gated IPA to the ungated hash taken before the gate,
    // so the fixture writes that one line for the bytes above, as the ungated step would have.
    mkdirSync(join(dir, "ungated"), { recursive: true });
    writeFileSync(join(dir, "ungated", "UNGATED-SHA256SUMS.txt"),
      `${createHash("sha256").update(opts.ipa ?? "fake ipa bytes\n").digest("hex")}  LabelLeaf.ipa\n`);
    return { RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: join(dir, "summary.md") };
  }

  it("executed: a missing IPA with every report present fails", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, fixture(dir, { ipa: null }));
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("missing or empty at hash time");
    });
  });

  it("executed: an empty IPA fails", () => {
    inTemp((dir) => {
      expect(runStep(TITLE, dir, fixture(dir, { ipa: "" })).status).not.toBe(0);
    });
  });

  it("executed: one missing report fails the single shasum", () => {
    inTemp((dir) => {
      expect(runStep(TITLE, dir, fixture(dir, { omit: "symbol-check.txt" })).status).not.toBe(0);
    });
  });

  it("executed: everything present passes with correct hashes", () => {
    inTemp((dir) => {
      const result = runStep(TITLE, dir, fixture(dir));
      expect(result.status, result.stderr).toBe(0);
      const sums = readFileSync(join(dir, "report", "SHA256SUMS.txt"), "utf8");
      const sha = (text: string) => createHash("sha256").update(text).digest("hex");
      expect(sums).toContain(`${sha("fake ipa bytes\n")}  LabelLeaf.ipa`);
      for (const name of REPORTS) {
        expect(sums).toContain(`${sha(`${name} contents\n`)}  report/${name}`);
      }
    });
  });

  it("executed: the artifact chain assert stops a reports only artifact", () => {
    inTemp((dir) => {
      const env = fixture(dir, { ipa: null });
      writeFileSync(join(dir, "report", "SHA256SUMS.txt"), "stale sums\n");
      const result = runStep("Assert the IPA is present and nonempty before saving the artifact", dir, env);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("no artifact is saved");
    });
    expect(lineOf("Assert the IPA is present")).toBeGreaterThan(lineOf("Write the hash file"));
    expect(lineOf("Assert the IPA is present")).toBeLessThan(lineOf("Save the exact IPA"));
  });
  it("executed: an empty report fails at hash time, silent typecheck alone does not", () => {
    inTemp((dir) => {
      const env = fixture(dir);
      writeFileSync(join(dir, "report", "symbol-check.txt"), "");
      const result = runStep(TITLE, dir, env);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("missing or empty at hash time");
    });
    inTemp((dir) => {
      const env = fixture(dir);
      writeFileSync(join(dir, "report", "typecheck.txt"), "");
      expect(runStep(TITLE, dir, env).status).toBe(0);
    });
  });

  it("executed: the artifact assert re-runs the hashes, so a swapped IPA fails and the same bytes pass", () => {
    inTemp((dir) => {
      const env = fixture(dir);
      expect(runStep(TITLE, dir, env).status).toBe(0);
      const assertTitle = "Assert the IPA is present and nonempty before saving the artifact";
      expect(runStep(assertTitle, dir, env).status).toBe(0);
      writeFileSync(join(dir, "LabelLeaf.ipa"), "different nonempty bytes\n");
      expect(runStep(assertTitle, dir, env).status).not.toBe(0);
    });
  });
});

describe("no remaining compound or pipeline shape masks its first failure", () => {
  it("neither workflow pipes a brace compound or hides a substitution in a test", () => {
    const shots = read(".github", "workflows", "ios-simulator-screenshots.yml");
    for (const text of [workflow, shots]) {
      // A compound that feeds a pipeline is the masking shape itself.
      expect(text).not.toMatch(/\}\s*\|/);
      // A substitution as a test operand or a bare argument loses its own exit code.
      expect(text).not.toContain(' = "$(');
      expect(text).not.toContain('test "$(');
      expect(text).not.toMatch(/[^\w"]\$\((security|node|ls|find|xcrun) /);
    }
  });

  it("executed: a failing first command in a single command tee pipeline fails the step", () => {
    inTemp((dir) => {
      mkdirSync(join(dir, "scripts"), { recursive: true });
      writeFileSync(join(dir, "scripts", "ios-source-verify.sh"), "echo source check said no\nexit 7\n");
      const result = runStep("Guard the store build number and the source (fail closed)", dir, {
        RUNNER_TEMP: join(dir, "runner"),
        STORE_BUILD_NUMBER: "1",
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      });
      expect(result.status).toBe(7);
      expect(result.stdout).toContain("source check said no");
    });
  });

  it("executed: a missing report inside a standalone summary compound fails the step", () => {
    inTemp((dir) => {
      mkdirSync(join(dir, "runner", "report"), { recursive: true });
      // The stub gate exits 0 and writes no report, so only the summary compound can catch it.
      const result = runStep("Assert exactly one nonempty embedded JavaScript bundle", dir, {
        PATH: stubPath(dir, { npx: "exit 0" }),
        RUNNER_TEMP: join(dir, "runner"),
        IPA_PATH: join(dir, "LabelLeaf.ipa"),
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      });
      expect(result.status).not.toBe(0);
    });
  });
});

describe("generated candidates are counted, never first picked", () => {
  it("executed: two workspaces fail the archive step before xcodebuild", () => {
    inTemp((dir) => {
      mkdirSync(join(dir, "ios", "LabelLeaf.xcworkspace"), { recursive: true });
      mkdirSync(join(dir, "ios", "Other.xcworkspace"), { recursive: true });
      const result = runStep("Archive", dir, {
        PATH: stubPath(dir, { xcodebuild: "echo should not run; exit 9" }),
        RUNNER_TEMP: join(dir, "runner"),
        KEYCHAIN_PATH: join(dir, "keychain"),
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("expected one generated Xcode workspace, found 2");
    });
  });

  it("executed: two generated Info.plist files fail the build number step", () => {
    inTemp((dir) => {
      writeFileSync(join(dir, "app.json"), JSON.stringify({ expo: { ios: { buildNumber: "2" } } }));
      for (const name of ["LabelLeaf", "Other"]) {
        mkdirSync(join(dir, "ios", name), { recursive: true });
        writeFileSync(join(dir, "ios", name, "Info.plist"), "synthetic\n");
      }
      const result = runStep("Set build number from workflow input", dir, { BUILD_NUMBER: "2" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("expected one generated app Info.plist, found 2");
    });
  });
});
