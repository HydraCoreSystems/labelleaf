import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

// BACKUP REACHABILITY. The versionCode 3 audit could see a `shareBackup` function name and a
// `labelleaf-backup.json` file name inside the shipped Hermes bundle, and it could not tell whether a
// live control reached them. This test answers that from source alone: nothing in the app can reach
// backup export or backup import, and no dead export line is left to ship.
//
// Release gate: backup returns only with its own phone round trip proved.

const ROOT = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

// This file names the strings it bans, so it never counts itself.
const SELF = join("storage", "backupReachability.test.ts");
const all = sourceFiles(ROOT)
  .map((p) => ({ path: relative(ROOT, p), text: readFileSync(p, "utf8") }))
  .filter((f) => f.path !== SELF);
const app = all.filter((f) => !/\.test\.tsx?$/.test(f.path));

const hits = (text: string, re: RegExp) => re.test(text);

describe("backup export and import cannot be reached from the app", () => {
  it("has no backup export function and no backup file name in any source file", () => {
    const offenders = all.filter((f) => hits(f.text, /shareBackup|labelleaf-backup\.json/)).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("imports the backup reader and builder only from the backup module and its test", () => {
    const offenders = app
      .filter((f) => !f.path.startsWith(join("storage", "backup.ts")))
      .filter((f) => /readBackup|buildBackup/.test(f.text))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("keeps the whole state replacement out of the app state, so no screen can swap the saved state", () => {
    const state = app.find((f) => f.path === join("state", "AppState.tsx"));
    expect(state).toBeTruthy();
    expect(state!.text).not.toContain("replaceAll");
    const offenders = app.filter((f) => f.text.includes("replaceAll")).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("keeps every backup word out of the Settings screen and the copy it reads", () => {
    const settings = app.find((f) => f.path === join("app", "settings.tsx"))!.text;
    expect(settings).not.toMatch(/backup|restore from/i);
    expect(settings).not.toContain("readBackup");
    expect(settings).not.toContain("buildBackup");
  });

  it("still holds the strict reader the later release will need", () => {
    const backup = app.find((f) => f.path === join("storage", "backup.ts"))!.text;
    expect(backup).toContain("export function readBackup");
    expect(backup).toContain("MAX_BACKUP_CHARS = 2_000_000");
  });
});

describe("the release gate words stay in the checklist", () => {
  it("says no manual backup or restore claim in this release", () => {
    const doc = readFileSync(join(__dirname, "..", "..", "docs", "release-checklist.md"), "utf8");
    expect(doc).toContain("no manual backup or restore claim in this release");
  });

  it("keeps the banned strings checked by the bundle verifier", () => {
    const script = readFileSync(join(__dirname, "..", "..", "scripts", "android-verify.sh"), "utf8");
    expect(script).toContain("Restore from backup");
    expect(script).toContain("injectStoreLibrary");
  });
});

// A quiet guard so a future backup screen cannot return without this file being read and changed.
it("does not ship a backup feature by accident", () => {
  const named = all.filter((f) => /Restore from backup|Save a backup/.test(f.text)).map((f) => f.path);
  expect(named).toEqual([]);
  expect(all.every((f) => !f.path.startsWith("app" + sep + "backup"))).toBe(true);
});
