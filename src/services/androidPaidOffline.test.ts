import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_ANNUAL, PLAN_MONTHLY, entitlementFrom, isEntitled, readEntitlement } from "../core/entitlement";

const platform = vi.hoisted(() => ({ OS: "android" }));
const awake = vi.hoisted(() => ({ fire: (() => undefined) as (s: string) => void }));
const lib = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const vault = new Map<string, string>();

vi.mock("react-native", () => ({
  Platform: platform,
  AppState: { addEventListener: (_: string, f: (s: string) => void) => ((awake.fire = f), { remove: () => undefined }) },
}));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItem: (k: string) => vault.get(k) ?? null,
  setItem: (k: string, v: string) => void vault.set(k, v),
}));
vi.mock("./storeLibrary", () => ({ iapLibrary: () => lib.current }));

import { cachedEntitlement, cachedUnlimited, startIap } from "./iap";

const DAY = 86_400_000;
const store = { answer: "active" as "active" | "none" | "offline" | "inactive" };

lib.current = {
  initConnection: async () => true,
  purchaseUpdatedListener: () => ({ remove: () => undefined }),
  purchaseErrorListener: () => ({ remove: () => undefined }),
  endConnection: async () => undefined,
  getAvailablePurchases: async () => [],
  getActiveSubscriptions: async () => {
    if (store.answer === "offline") throw new Error("Play is not reachable");
    if (store.answer === "none") return [];
    return [{ productId: PLAN_ANNUAL, isActive: store.answer === "active" }];
  },
};

const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vault.clear();
  platform.OS = "android";
  store.answer = "active";
});

describe("a paid Android grower with no signal", () => {
  it("stays unlimited at 2 days and at 40 days, then loses it only on a clear inactive answer", async () => {
    const seen: boolean[] = [];
    const stop = startIap((e) => seen.push(isEntitled(e, Date.now())));
    await settle();
    expect(seen).toEqual([true]);
    const t0 = Date.now();

    store.answer = "offline";
    awake.fire("active");
    await settle();
    expect(seen).toEqual([true]); // no answer, so nothing was reported
    expect(cachedUnlimited(t0 + 2 * DAY)).toBe(true);
    expect(cachedUnlimited(t0 + 40 * DAY)).toBe(true);

    // The phone is restarted: the cached answer is read again from the vault.
    expect(isEntitled(cachedEntitlement(), t0 + 40 * DAY)).toBe(true);

    store.answer = "none"; // Play answers with no active plan
    awake.fire("active");
    await settle();
    expect(seen).toEqual([true, false]);
    expect(cachedUnlimited(t0 + 40 * DAY)).toBe(false);
    stop();
  });

  it("also ends on an answer that lists the plan as inactive", async () => {
    const stop = startIap(() => undefined);
    await settle();
    store.answer = "inactive";
    awake.fire("active");
    await settle();
    expect(cachedUnlimited(Date.now() + DAY)).toBe(false);
    stop();
  });
});

describe("the entitlement rules", () => {
  const NOW = Date.now();
  it("on Android an undated active plan is open ended; on iPhone it is still one day", () => {
    expect(entitlementFrom([{ productId: PLAN_MONTHLY, isActive: true }], NOW, "android")).toEqual({ until: null, open: true });
    expect(entitlementFrom([{ productId: PLAN_MONTHLY, isActive: true }], NOW, "ios")).toEqual({ until: NOW + DAY });
    expect(isEntitled({ until: NOW + DAY }, NOW + 2 * DAY)).toBe(false);
  });
  it("an inactive or missing plan is not open ended", () => {
    expect(entitlementFrom([{ productId: PLAN_MONTHLY, isActive: false }], NOW, "android")).toEqual({ until: null });
    expect(entitlementFrom([], NOW, "android")).toEqual({ until: null });
    expect(entitlementFrom([{ productId: "com.other", isActive: true }], NOW, "android")).toEqual({ until: null });
  });
  it("a saved open answer survives a read, and a damaged one reads as none", () => {
    expect(readEntitlement({ until: null, open: true })).toEqual({ until: null, open: true });
    expect(readEntitlement({ open: "yes" })).toEqual({ until: null });
    expect(readEntitlement("garbage")).toEqual({ until: null });
  });
  it("an existing dated entitlement from the shipped version still reads the same", () => {
    expect(readEntitlement({ until: NOW + 10 * DAY })).toEqual({ until: NOW + 10 * DAY });
  });
});
