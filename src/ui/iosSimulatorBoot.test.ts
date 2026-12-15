import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Explicit timeout, never the default 5 seconds: these executed and pixel heavy machinery
// tests are the production gate, and a busy runner must not fail a correct build on wall
// clock. Spawned stubs carry their own shorter bounds where they run, so a hung stub still
// fails instead of looking like a pass.
vi.setConfig({ testTimeout: 180_000 });

// APPLE MACHINERY, SIMULATOR BOOT. The boot script is a shell script under `set -euo pipefail`, where a
// grep that finds nothing used to kill the script before its fallback ran, and the fallback words said
// plain iPhone while the sort could pick a Pro or an e model. These tests run the real script against
// a stub `xcrun` on PATH, so each tier is executed against a list built to tempt the old sort, the
// exact device and runtime are read back from the record file, and the plain messages are reached. A
// stub list proves nothing about which models a real runner lists or whether one boots.

const SCRIPT = join(__dirname, "..", "..", "scripts", "ios-simulator-boot.sh");

const XCRUN = `#!/usr/bin/env bash
set -euo pipefail
case "$*" in
  "simctl list runtimes")
    if [ "\${FAKE_RUNTIME:-yes}" = "no" ]; then
      echo "== Runtimes =="
    else
      echo "iOS 26.1 (23B80) - com.apple.CoreSimulator.SimRuntime.iOS-26-1"
      echo "iOS 27.0 (24A100) - com.apple.CoreSimulator.SimRuntime.iOS-27-0"
      echo "iOS 28.0 (25A100) - com.apple.CoreSimulator.SimRuntime.iOS-28-0 (unavailable, runtime path not found)"
    fi
    ;;
  "simctl list devicetypes")
    case "\${FAKE_SCENARIO:-promax}" in
      promax)
        printf 'iPhone 16 Pro Max (com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max)\\n'
        printf 'iPhone 17 Pro Max (com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max)\\n'
        printf 'iPhone 17 (com.apple.CoreSimulator.SimDeviceType.iPhone-17)\\n'
        printf 'iPhone 18 Pro Max (com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro-Max) (unavailable)\\n'
        ;;
      plain)
        # No Pro Max. The old grep and sort could land on the Pro or the e model.
        printf 'iPhone 16 (com.apple.CoreSimulator.SimDeviceType.iPhone-16)\\n'
        printf 'iPhone 16e (com.apple.CoreSimulator.SimDeviceType.iPhone-16e)\\n'
        printf 'iPhone 17 Pro (com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro)\\n'
        printf 'iPhone 17 (com.apple.CoreSimulator.SimDeviceType.iPhone-17)\\n'
        ;;
      remaining)
        printf 'iPhone 16e (com.apple.CoreSimulator.SimDeviceType.iPhone-16e)\\n'
        printf 'iPhone 17 Pro (com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro)\\n'
        ;;
      none)
        printf 'iPad Pro (com.apple.CoreSimulator.SimDeviceType.iPad-Pro)\\n'
        ;;
    esac
    ;;
  "simctl list devices")
    if [ "\${FAKE_LIST_FAIL:-no}" = "yes" ]; then exit 5; fi
    echo "== Devices =="
    echo "    LabelLeaf Shots (FAKE-UDID) (Booted)"
    ;;
  simctl\\ create*)
    echo "FAKE-UDID"
    ;;
  *)
    exit 0
    ;;
esac
`;

function withStubXcrun() {
  const dir = mkdtempSync(join(tmpdir(), "labelleaf-xcrun-"));
  writeFileSync(join(dir, "xcrun"), XCRUN, { mode: 0o755 });
  return {
    dir,
    record: join(dir, "report", "simulator.txt"),
    run: (env: Record<string, string> = {}, record = true) =>
      spawnSync(
        "bash",
        record ? [SCRIPT, "LabelLeaf Shots", join(dir, "report", "simulator.txt")] : [SCRIPT, "LabelLeaf Shots"],
        {
          encoding: "utf8",
          timeout: 60_000,
          env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ""}`, ...env },
        },
      ),
    clean: () => rmSync(dir, { recursive: true, force: true }),
  };
}

describe("the boot script picks what its words say", () => {
  it("prefers the last Pro Max in version sort when the image has one", () => {
    const stub = withStubXcrun();
    try {
      const result = stub.run();
      expect(result.status, result.stderr).toBe(0);
      expect(result.stderr).toContain("device type: com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max");
      expect(result.stderr).not.toContain("no iPhone Pro Max");
      expect(result.stdout.trim().split("\n").pop()).toBe("FAKE-UDID");
    } finally {
      stub.clean();
    }
  });

  it("with no Pro Max picks a plain iPhone, never the Pro or the e model beside it", () => {
    const stub = withStubXcrun();
    try {
      const result = stub.run({ FAKE_SCENARIO: "plain" });
      expect(result.status, result.stderr).toBe(0);
      expect(result.stderr).toContain("last plain iPhone device type in version sort");
      expect(result.stderr).toContain("device type: com.apple.CoreSimulator.SimDeviceType.iPhone-17\n");
      expect(result.stderr).not.toContain("newest plain iPhone");
      const record = readFileSync(stub.record, "utf8");
      expect(record).toContain("device type: com.apple.CoreSimulator.SimDeviceType.iPhone-17\n");
      expect(record).toContain("runtime: com.apple.CoreSimulator.SimRuntime.iOS-27-0");
      expect(record).toContain("selection: no Pro Max; last plain iPhone <number> device type in version sort");
      expect(record).toContain("udid: FAKE-UDID");
    } finally {
      stub.clean();
    }
  });

  it("with no Pro Max and no plain iPhone says so and records the exact model it took", () => {
    const stub = withStubXcrun();
    try {
      const result = stub.run({ FAKE_SCENARIO: "remaining" });
      expect(result.status, result.stderr).toBe(0);
      expect(result.stderr).toContain("whatever model it is");
      const record = readFileSync(stub.record, "utf8");
      expect(record).toContain("device type: com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro");
      expect(record).toContain("selection: no Pro Max and no plain iPhone; last remaining iPhone");
      expect(record).not.toContain("newest");
    } finally {
      stub.clean();
    }
  });

  it("still runs with no record file named", () => {
    const stub = withStubXcrun();
    try {
      const result = stub.run({}, false);
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout.trim()).toBe("FAKE-UDID");
    } finally {
      stub.clean();
    }
  });
});

describe("the plain messages are reachable and failures are not masked", () => {
  it("fails with the plain message when no runtime is installed", () => {
    const stub = withStubXcrun();
    try {
      const result = stub.run({ FAKE_RUNTIME: "no" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("no iOS simulator runtime is installed on this runner");
    } finally {
      stub.clean();
    }
  });

  it("fails with the plain message when no iPhone device type exists", () => {
    const stub = withStubXcrun();
    try {
      const result = stub.run({ FAKE_SCENARIO: "none" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("no iPhone device type is installed on this runner");
    } finally {
      stub.clean();
    }
  });

  it("a failing simctl device list fails the script instead of looking like no old device", () => {
    const stub = withStubXcrun();
    try {
      expect(stub.run({ FAKE_LIST_FAIL: "yes" }).status).not.toBe(0);
    } finally {
      stub.clean();
    }
  });
});
