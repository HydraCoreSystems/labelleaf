import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gateScreens, parseA11y, screenProblems, visibleIdentity, type Frame } from "../../scripts/screenshot-gate";
import { judgeBundles } from "../../scripts/ipa-bundle-gate";

// Explicit timeout, never the default 5 seconds: these executed machinery tests are the
// production gate, and a busy runner must not fail a correct build on wall clock. Spawned
// stubs carry their own shorter bounds, so a hung stub still fails.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, REPAIR3 ADVERSARIAL CASES. Real IPA shaped zips through the bundle and
// symbol CLIs, stub file and nm tools on PATH, hand made accessibility dumps through the
// screenshot rules, and a renamed source file through the source check. Synthetic fixtures
// only. Nothing here builds, signs, dispatches, or proves a runner, a real IPA, a real dump,
// OCR, or a picture a person looked at.

const ROOT = join(__dirname, "..", "..");

// Repair19: the checker now requires the sentinel symbols every real iPhoneOS SDK exports
// (_objc_msgSend, _strlen, _swift_once, _OBJC_CLASS_$_NSString) before it resolves any app
// symbol, and stops as an SDK parser failure without them. Every fixture SDK meant to load
// carries them in a stub of their own, so each case below still fails or clears for its own
// reason, never for a missing sentinel. An SDK meant to be empty stays empty.
const SENTINEL_STUB =
  "--- !tapi-tbd\ntbd-version: 4\ntargets: [ arm64-ios ]\ninstall-name: '/usr/lib/libSentinels.dylib'\n" +
  "exports:\n  - targets: [ arm64-ios ]\n    symbols: [ _objc_msgSend, _strlen, _swift_once ]\n" +
  "    objc-classes: [ NSString ]\n...\n";

function inTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-repair3-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A real zip, entries named exactly, numbers meaning that many synthetic bytes. */
function makeIpa(dir: string, entries: Record<string, number | string>): string {
  const stage = join(dir, "stage");
  const names: string[] = [];
  for (const [name, body] of Object.entries(entries)) {
    const full = join(stage, name);
    if (name.endsWith("/")) {
      // A real directory entry, the shape an Xcode export carries beside its files.
      mkdirSync(full, { recursive: true });
    } else {
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, typeof body === "number" ? Buffer.alloc(body, 65) : body);
    }
    names.push(name);
  }
  const ipa = join(dir, "LabelLeaf.ipa");
  const code = [
    "import sys, zipfile",
    "stage, ipa, names = sys.argv[1], sys.argv[2], sys.argv[3:]",
    "z = zipfile.ZipFile(ipa, 'w')",
    "for n in names: z.write(stage + '/' + n, n)",
    "z.close()",
  ].join("\n");
  const made = spawnSync("python3", ["-c", code, stage, ipa, ...names], { encoding: "utf8", timeout: 60_000 });
  expect(made.status, made.stderr).toBe(0);
  return ipa;
}

/** A real XML plist: the symbol gate parses it and binds executable, bundle, and family. */
export const SYNTHETIC_PLIST =
  '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>' +
  "<key>CFBundleExecutable</key><string>LabelLeaf</string>" +
  "<key>CFBundleIdentifier</key><string>com.gatheringmoss.labelleaf</string>" +
  "<key>UIDeviceFamily</key><array><integer>1</integer></array>" +
  "</dict></plist>\n";
const GOOD_IPA: Record<string, number | string> = {
  "Payload/": 0,
  "Payload/LabelLeaf.app/": 0,
  "Payload/LabelLeaf.app/Frameworks/": 0,
  "Payload/LabelLeaf.app/main.jsbundle": 100_000,
  "Payload/LabelLeaf.app/Info.plist": SYNTHETIC_PLIST,
  "Payload/LabelLeaf.app/LabelLeaf": "synthetic executable\n",
};

function runBundle(ipa: string) {
  const r = spawnSync(join(ROOT, "node_modules", ".bin", "tsx"), [join(ROOT, "scripts", "ipa-bundle-gate.ts"), ipa], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

describe("the bundle CLI is bound to the one LabelLeaf app", () => {
  it("executed: a good IPA at exactly the floor passes", () => {
    inTemp((dir) => {
      const r = runBundle(makeIpa(dir, GOOD_IPA));
      expect(r.status, r.text).toBe(0);
      expect(r.text).toContain("at or above the size only floor");
    });
  });

  it("executed: the only bundle in another app fails, identity in LabelLeaf or not", () => {
    inTemp((dir) => {
      const r = runBundle(
        makeIpa(dir, {
          "Payload/Other.app/main.jsbundle": 100_001,
          "Payload/LabelLeaf.app/Info.plist": SYNTHETIC_PLIST,
        }),
      );
      expect(r.status).toBe(1);
      expect(r.text).toContain("exactly one app, Payload/LabelLeaf.app");
    });
  });

  it("executed: two apps with one bundle fails", () => {
    inTemp((dir) => {
      expect(runBundle(makeIpa(dir, { ...GOOD_IPA, "Payload/Other.app/Info.plist": "x\n" })).status).toBe(1);
    });
  });

  it("executed: a root only bundle fails", () => {
    inTemp((dir) => {
      expect(runBundle(makeIpa(dir, { "main.jsbundle": 100_001 })).status).toBe(1);
    });
  });

  it("executed: no executable fails", () => {
    inTemp((dir) => {
      const entries = { ...GOOD_IPA };
      delete entries["Payload/LabelLeaf.app/LabelLeaf"];
      const r = runBundle(makeIpa(dir, entries));
      expect(r.status).toBe(1);
      expect(r.text).toContain("LabelLeaf is missing or empty");
    });
  });
});

function symbolFixture(dir: string, nmMode: string, sdkBody: string | null) {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, "file"),
    `#!/usr/bin/env bash\nfor last in "$@"; do :; done\ncase "$last" in */LabelLeaf) echo "Mach-O 64-bit executable arm64" ;; *) echo "data" ;; esac\n`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(bin, "nm"),
    [
      "#!/usr/bin/env bash",
      `case "${nmMode}" in`,
      "  garbage) echo 'totally unrecognized output' ;;",
      "  empty) : ;;",
      "  *)",
      '    case "$*" in',
      "      *\"-g -U\"*) printf '%s\\n' '0000000100000000 (__TEXT,__text) external [no dead strip] _main' '0000000000000008 (common) external _common_thing' '0000000000000000 (absolute) external _absolute_thing' '0000000100001000 (indirect) external _indirect_thing (for _main)' '0000000100002000 (__TEXT,__text) weak private external _weak_thing' ;;",
      `      *) ${nmMode === "weakonly" ? "echo '         (undefined) weak external _system_thing (from libSystem)'" : "printf '%s\\n' '         (undefined) external _system_thing (from libSystem)' '         (undefined) external _flat_thing (flat namespace)' '         (undefined) external _dynamic_thing (dynamically looked up)' '         (prebound undefined) external _system_thing (from libSystem)' '0000000000000008 (common) external _common_thing'"} ;;`,
      "    esac ;;",
      "esac",
      "",
    ].join("\n"),
    { mode: 0o755 },
  );
  const sdk = join(dir, "sdk");
  mkdirSync(sdk, { recursive: true });
  if (sdkBody !== null) writeFileSync(join(sdk, "libSystem.tbd"), sdkBody);
  if (sdkBody) writeFileSync(join(sdk, "Sentinels.tbd"), SENTINEL_STUB);
  return { bin, sdk };
}

function runSymbols(dir: string, ipa: string, nmMode = "good", sdkBody: string | null = "exports:\n  - archs: [ arm64 ]\n    symbols: [ _system_thing, _flat_thing, _dynamic_thing ]\n") {
  const { bin, sdk } = symbolFixture(dir, nmMode, sdkBody);
  const r = spawnSync("python3", [join(ROOT, "scripts", "check_ipa_symbols.py"), ipa, "--sdk", sdk], {
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` },
  });
  return { status: r.status, text: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

describe("the symbol CLI never clears what it did not examine", () => {
  it("executed: one Mach-O executable, parsed symbols, and a nonempty SDK pass", () => {
    inTemp((dir) => {
      const r = runSymbols(dir, makeIpa(dir, GOOD_IPA));
      expect(r.status, r.text).toBe(0);
      expect(r.text).toContain("Mach-O binaries checked: 1");
      expect(r.text).toContain("Strong undefined symbols examined: 4");
    });
  });

  it("executed: zero binaries fails, never CLEAR", () => {
    inTemp((dir) => {
      const r = runSymbols(
        dir,
        makeIpa(dir, {
          "Payload/LabelLeaf.app/main.jsbundle": 100_001,
          "Payload/LabelLeaf.app/Info.plist": SYNTHETIC_PLIST,
        }),
      );
      expect(r.status).toBe(1);
      expect(r.text).toContain("FAIL CLOSED");
      expect(r.text).not.toContain("RESULT: CLEAR");
    });
  });

  it("executed: unrecognized nm output, empty nm output, and zero strong undefined each fail", () => {
    for (const mode of ["garbage", "empty", "weakonly"]) {
      inTemp((dir) => {
        const r = runSymbols(dir, makeIpa(dir, GOOD_IPA), mode);
        expect(r.status, `${mode}: ${r.text}`).not.toBe(0);
        expect(r.text).toContain("FAIL CLOSED");
      });
    }
  });

  it("executed: an empty SDK, no stubs, an unresolved symbol, and two apps each fail", () => {
    inTemp((dir) => expect(runSymbols(dir, makeIpa(dir, GOOD_IPA), "good", "").status).toBe(1));
    inTemp((dir) => expect(runSymbols(dir, makeIpa(dir, GOOD_IPA), "good", null).status).toBe(1));
    inTemp((dir) => {
      const r = runSymbols(dir, makeIpa(dir, GOOD_IPA), "good", "exports:\n  - archs: [ arm64 ]\n    symbols: [ _other_thing ]\n");
      expect(r.status).toBe(1);
      expect(r.text).toContain("UNRESOLVED");
    });
    inTemp((dir) => {
      const r = runSymbols(dir, makeIpa(dir, { ...GOOD_IPA, "Payload/Other.app/Info.plist": "x\n" }));
      expect(r.status).toBe(1);
      expect(r.text).toContain("exactly one app");
    });
  });
});

type Extra = Record<string, unknown>;
const el = (text: string, y: number, extra: Extra = {}): Extra => ({
  AXLabel: text,
  role: "static text",
  frame: { x: 16, y, width: 343, height: 28 },
  ...extra,
});
const dumpOf = (elements: Extra[], width = 375, height = 667): string =>
  JSON.stringify([{ AXLabel: "LabelLeaf", role: "application", frame: { x: 0, y: 0, width, height } }, ...elements]);
const TOP = [el("LabelLeaf Unlimited", 90), el("Every feature works the same, free or not.", 190)];
const DOWN = el("The store could not be reached. Your labels and your count are safe.", 260);

describe("screenshot identity, repair3 cases", () => {
  it("the Settings plan card can never be 04-paywall-scrolled, and the terms lines can", () => {
    const settings = dumpOf([el("Your plan", 300), el("See Unlimited plans", 380), el("Restore purchases", 460)]);
    expect(screenProblems("04-paywall-scrolled", settings).length).toBeGreaterThan(0);
    const terms = dumpOf([
      el("Payment is charged to your Apple Account at confirmation of purchase.", 380),
      el("Manage or cancel any time in your Apple Account settings.", 500),
    ]);
    expect(screenProblems("04-paywall-scrolled", terms)).toEqual([]);
    const termsPlusSettings = dumpOf([
      el("Payment is charged to your Apple Account at confirmation of purchase.", 380),
      el("Manage or cancel any time in your Apple Account settings.", 500),
      el("Your plan", 100),
    ]);
    expect(screenProblems("04-paywall-scrolled", termsPlusSettings).length).toBeGreaterThan(0);
  });

  it("hidden ancestors and stated opacity or alpha zero satisfy nothing", () => {
    const ancestor = JSON.stringify([
      { AXLabel: "LabelLeaf", role: "application", frame: { x: 0, y: 0, width: 375, height: 667 } },
      { role: "group", hidden: true, frame: { x: 0, y: 0, width: 375, height: 600 }, children: [...TOP, DOWN] },
    ]);
    expect(screenProblems("03-paywall-top", ancestor).length).toBeGreaterThan(0);
    for (const extra of [{ opacity: 0 }, { alpha: 0 }, { opacity: "0" }]) {
      expect(screenProblems("03-paywall-top", dumpOf([...TOP, { ...DOWN, ...extra }])).length).toBeGreaterThan(0);
    }
    const hiddenAncestorOpacity = JSON.stringify([
      { AXLabel: "LabelLeaf", role: "application", frame: { x: 0, y: 0, width: 375, height: 667 } },
      { role: "group", opacity: 0, children: [...TOP, DOWN] },
    ]);
    expect(screenProblems("03-paywall-top", hiddenAncestorOpacity).length).toBeGreaterThan(0);
  });

  it("one conglomerate label, a full screen group, and one point frames satisfy nothing", () => {
    const one = dumpOf([
      el("LabelLeaf Unlimited Every feature works the same The store could not be reached", 200),
    ]);
    expect(screenProblems("03-paywall-top", one).length).toBeGreaterThan(0);
    const full = dumpOf([
      {
        AXLabel: "LabelLeaf Unlimited Every feature works the same The store could not be reached",
        role: "group",
        frame: { x: 0, y: 0, width: 375, height: 667 },
      },
    ]);
    expect(screenProblems("03-paywall-top", full).length).toBeGreaterThan(0);
    const tiny = dumpOf(
      [...TOP, DOWN].map((e, i) => ({ ...e, frame: { x: 16, y: 100 + i * 50, width: 343, height: 1 } })),
    );
    expect(screenProblems("03-paywall-top", tiny).length).toBeGreaterThan(0);
  });

  it("a real plan needs distinct elements and a store digit before the period words", () => {
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, el("Choose Monthly a month", 320)])).length).toBeGreaterThan(0);
    expect(
      screenProblems("03-paywall-top", dumpOf([...TOP, el("store price a month", 300), el("Choose Monthly", 360)])).length,
    ).toBeGreaterThan(0);
    expect(screenProblems("03-paywall-top", dumpOf([...TOP, el("CHF 9 a month", 300), el("Choose Monthly", 360)]))).toEqual([]);
  });

  it("a frameless prompt and an alertDialog role fail closed; hidden ones do not trip", () => {
    const frameless = dumpOf([...TOP, DOWN, { AXLabel: "Don't Allow", role: "button" }]);
    expect(screenProblems("03-paywall-top", frameless).some((p) => p.includes("system prompt"))).toBe(true);
    const dialog = dumpOf([...TOP, DOWN, { AXLabel: "Something", role: "alertDialog" }]);
    expect(screenProblems("03-paywall-top", dialog).some((p) => p.includes("alert or dialog"))).toBe(true);
    const hidden = dumpOf([...TOP, DOWN, { AXLabel: "Don't Allow", role: "alertDialog", hidden: true }]);
    expect(screenProblems("03-paywall-top", hidden)).toEqual([]);
  });

  it("visible identity carries the screen frame, and an after dump shape must agree with the PNG", () => {
    const a = parseA11y(dumpOf([el("Your plan", 300)], 375, 667));
    const b = parseA11y(dumpOf([el("Your plan", 300)], 375, 800));
    expect(visibleIdentity(a)).not.toBe(visibleIdentity(b));
    const good = dumpOf([el("Your plan", 380), el("See Unlimited plans", 450)]);
    const after = dumpOf([el("Your plan", 380), el("See Unlimited plans", 450)], 375, 800);
    const frame: Frame = {
      shot: {
        name: "02b-settings-plan",
        width: 750,
        height: 1334,
        bytes: 50_000,
        sha256: "synthetic",
        distinct: 20,
        topShare: 0.5,
        flatShare: 0.9,
      },
      a11y: good,
      a11yAfter: after,
      image: { width: 750, height: 1334, channels: 3, data: Buffer.alloc(750 * 1334 * 3, 200) },
      diffFromPrev: null,
    };
    const problems = gateScreens([frame], { required: ["02b-settings-plan"] });
    expect(problems.some((p) => p.includes("after dump screen"))).toBe(true);
  });

  it("required words on the application element satisfy nothing, and an AXApplication root reads", () => {
    const onRoot = JSON.stringify([
      {
        AXLabel: "LabelLeaf Unlimited Every feature works the same The store could not be reached",
        role: "AXApplication",
        frame: { x: 0, y: 0, width: 375, height: 667 },
      },
    ]);
    expect(screenProblems("03-paywall-top", onRoot).length).toBeGreaterThan(0);
    const axRoot = JSON.stringify([
      { role: "AXApplication", frame: { x: 0, y: 0, width: 375, height: 667 } },
      ...TOP,
      DOWN,
    ]);
    expect(screenProblems("03-paywall-top", axRoot)).toEqual([]);
  });

  it("a built folder must be LabelLeaf.app with no nested app", () => {
    const entries = [
      { name: "main.jsbundle", size: 100_000 },
      { name: "Info.plist", size: 10 },
      { name: "LabelLeaf", size: 10 },
    ];
    expect(judgeBundles(entries, 100_000, { kind: "app", appName: "LabelLeaf.app" }).problems).toEqual([]);
    expect(judgeBundles(entries, 100_000, { kind: "app", appName: "Other.app" }).problems.length).toBeGreaterThan(0);
    expect(
      judgeBundles([...entries, { name: "Watch.app/Info.plist", size: 10 }], 100_000, {
        kind: "app",
        appName: "LabelLeaf.app",
      }).problems.length,
    ).toBeGreaterThan(0);
  });

  it("the overlay claim says only what dump PNG dump proves", () => {
    const gate = readFileSync(join(ROOT, "scripts", "screenshot-gate.ts"), "utf8");
    const doc = readFileSync(join(ROOT, "docs", "ios-source-readiness.md"), "utf8");
    for (const text of [gate, doc]) {
      expect(text).toContain("picture only overlay");
      expect(text).not.toContain("cannot split the dump from the picture without failing");
    }
  });
});

describe("source verify and test timeouts", () => {
  it("executed: a renamed typed price file fails closed, never vacuous and green", () => {
    inTemp((dir) => {
      for (const rel of [
        "scripts/ios-source-verify.sh",
        "app.json",
        "package.json",
        ".github/workflows/ios-build.yml",
        ".github/workflows/ios-simulator-screenshots.yml",
      ]) {
        mkdirSync(join(dir, dirname(rel)), { recursive: true });
        copyFileSync(join(ROOT, rel), join(dir, rel));
      }
      for (const name of [
        "check_ipa_symbols.py",
        "ios-signing-scope.ts",
        "ipa-bundle-gate.ts",
        "screenshot-gate.ts",
        "run-test-gate.sh",
        "ios-device-family.ts",
        "ios-simulator-boot.sh",
        "ios-simulator-shots.sh",
      ]) {
        writeFileSync(join(dir, "scripts", name), "synthetic\n");
      }
      // Three of the four price files exist. copy.ts was renamed away on purpose.
      for (const rel of ["src/core/entitlement.ts", "src/app/paywall.tsx", "src/ui/PlanCard.tsx"]) {
        mkdirSync(join(dir, dirname(rel)), { recursive: true });
        writeFileSync(join(dir, rel), "export const synthetic = true;\n");
      }
      const r = spawnSync("bash", [join(dir, "scripts", "ios-source-verify.sh"), "1"], {
        encoding: "utf8",
        timeout: 60_000,
      });
      expect(r.status).toBe(1);
      expect(`${r.stdout}${r.stderr}`).toContain("src/ui/copy.ts is missing or unreadable");
      expect(`${r.stdout}${r.stderr}`).not.toContain("ok:    no typed store price");
    });
  });

  it("every machinery test file states an explicit timeout", () => {
    for (const name of [
      "iosBuildWorkflow",
      "iosScreenshotWorkflow",
      "iosScreenshotGate",
      "iosSigningScope",
      "ipaBundleGate",
      "iosDeviceFamily",
      "iosSimulatorBoot",
      "runTestGate",
      "iosReadiness",
      "iosSymbolScript",
      "iosMachineryRepair3",
      "iosMachineryRepair4",
    ]) {
      const text = readFileSync(join(ROOT, "src", "ui", `${name}.test.ts`), "utf8");
      expect(text, name).toMatch(/vi\.setConfig\(\{ testTimeout: 180_000 \}\)/);
      expect(text, name).not.toMatch(/timeout: (?:[1-5]?[0-9]_000)/);
    }
  });
});
