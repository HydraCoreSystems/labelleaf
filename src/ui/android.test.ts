import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The real Settings screen, drawn with the web build of React Native while the platform reads "android".
// This is a render test in a plain process, not a run on an Android phone.
vi.mock("react-native", async () => {
  const web = await vi.importActual<Record<string, unknown>>("react-native-web");
  return { ...web, Platform: { OS: "android", select: (o: Record<string, unknown>) => o.android ?? o.default } };
});
vi.mock("react-native-svg", () => {
  const stub = () => null;
  return { default: stub, Circle: stub, G: stub, Path: stub, Rect: stub };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children }));
vi.mock("expo-router", () => ({ router: { push: () => undefined } }));
vi.mock("expo-secure-store", () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItem: () => null, setItem: () => undefined }));
vi.mock("../state/AppState", () => ({ useApp: () => ({ state: { settings: { usualGenus: "" } }, setUsualGenus: () => undefined }) }));
const plan = vi.hoisted(() => ({ left: 30 }));
vi.mock("../state/Purchases", () => ({ usePurchases: () => ({ unlimited: false, left: plan.left, setEntitlement: () => undefined }) }));

import SettingsScreen from "../app/settings";
import { ANDROID_PACKAGE, PLAY_TERMS_URL, TERMS_URL, termsUrl } from "../core/links";
import { COPY, storeTerms } from "./copy";

describe("the Settings plan card on Android, free plan", () => {
  it("renders the upgrade control and Restore purchases at every free count", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    for (const left of [30, 12, 0]) {
      plan.left = left;
      const html = renderToStaticMarkup(createElement(SettingsScreen));
      expect(html).toContain(`Free plan. ${left} of 30 free labels left.`);
      expect(html).toContain(COPY.plan.upgrade);
      expect(html).toContain(COPY.paywall.restore);
    }
  });
});

describe("store wording", () => {
  it("names Google Play on Android and Apple on an iPhone", () => {
    const android = storeTerms("android").join(" ");
    expect(android).toContain("Google Play");
    expect(android).not.toContain("Apple");
    const ios = storeTerms("ios").join(" ");
    expect(ios).toContain("Apple Account");
    expect(ios).not.toContain("Google");
    expect(termsUrl("android")).toBe(PLAY_TERMS_URL);
    expect(termsUrl("ios")).toBe(TERMS_URL);
  });
});

describe("Android config", () => {
  const app = JSON.parse(readFileSync(join(__dirname, "..", "..", "app.json"), "utf8")).expo;

  it("keeps version 1.1.0 and a versionCode above the 1 already on Play", () => {
    expect(app.version).toBe("1.1.0");
    expect(app.android.versionCode).toBeGreaterThan(1);
    expect(app.android.allowBackup).toBe(false);
    expect(app.android.package).toBe(ANDROID_PACKAGE);
  });
});
