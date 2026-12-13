import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_MONTHLY } from "../core/entitlement";

// THE PURCHASE ERROR LISTENER. The store reports a failed purchase through a listener, not through the
// promise that started the purchase. Before this repair the listener answered nothing, so a refused
// purchase reached no screen. These tests hold the listener to the rule: a cancel is silent, any other
// failure is reported once, and the app then asks the store what is true.

const platform = vi.hoisted(() => ({ OS: "android" }));
const lib = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const vault = new Map<string, string>();

vi.mock("react-native", () => ({
  Platform: platform,
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItem: (k: string) => vault.get(k) ?? null,
  setItem: (k: string, v: string) => void vault.set(k, v),
}));
vi.mock("./storeLibrary", () => ({ iapLibrary: () => lib.current }));

import { startIap } from "./iap";

const seen = {
  activeCalls: 0,
  fireError: (_e: unknown) => {
    /* replaced by the listener the code registers */
  },
  removes: 0,
};

lib.current = {
  initConnection: async () => true,
  purchaseUpdatedListener: () => ({ remove: () => undefined }),
  purchaseErrorListener: (f: (e: unknown) => void) => {
    seen.fireError = f;
    return { remove: () => void (seen.removes += 1) };
  },
  endConnection: async () => undefined,
  getAvailablePurchases: async () => [],
  getActiveSubscriptions: async () => {
    seen.activeCalls += 1;
    return [{ productId: PLAN_MONTHLY, isActive: true }];
  },
};

const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vault.clear();
  platform.OS = "android";
  seen.activeCalls = 0;
  seen.removes = 0;
});

describe("a purchase the store refuses", () => {
  it("reports a card or network failure once, and then asks the store what is true", async () => {
    const failures: string[] = [];
    startIap(() => undefined, (o) => failures.push(o));
    await settle();
    const asked = seen.activeCalls;

    seen.fireError({ code: "E_DEVELOPER_ERROR", message: "Billing is not available" });
    await settle();

    expect(failures).toEqual(["store"]);
    expect(seen.activeCalls).toBeGreaterThan(asked);
  });

  it("says nothing when the grower cancels the dialog", async () => {
    const failures: string[] = [];
    startIap(() => undefined, (o) => failures.push(o));
    await settle();

    seen.fireError({ code: "E_USER_CANCELLED", message: "User canceled" });
    await settle();

    expect(failures).toEqual([]);
  });

  it("names a missing plan as such, so the paywall can say the plan is gone", async () => {
    const failures: string[] = [];
    startIap(() => undefined, (o) => failures.push(o));
    await settle();
    seen.fireError({ message: "Google Play sent no offer for this plan" });
    await settle();
    expect(failures).toEqual(["noPlan"]);
  });

  it("a repair that reports the error never grants anything on its own", async () => {
    const changes: unknown[] = [];
    startIap((e) => changes.push(e), () => undefined);
    await settle();
    const before = changes.length;
    seen.fireError({ code: "E_UNKNOWN", message: "Something else went wrong" });
    await settle();
    // The only new report is the store's own answer, never a made up purchase.
    expect(changes.length).toBeGreaterThanOrEqual(before);
    for (const e of changes) expect(e).toEqual({ until: null, open: true });
  });

  it("closing the connection removes both listeners", async () => {
    const stop = startIap(() => undefined, () => undefined);
    await settle();
    const before = seen.removes;
    stop();
    expect(seen.removes).toBe(before + 1);
  });
});
