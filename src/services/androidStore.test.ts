import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANDROID_PACKAGE } from "../core/links";
import { PLAN_ANNUAL, PLAN_MONTHLY, needsAcknowledgement, playBaseOffer } from "../core/entitlement";

const platform = vi.hoisted(() => ({ OS: "android" }));
const lib = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const vault = new Map<string, string>();

vi.mock("react-native", () => ({ Platform: platform, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItem: (k: string) => vault.get(k) ?? null,
  setItem: (k: string, v: string) => void vault.set(k, v),
}));
vi.mock("./storeLibrary", () => ({ iapLibrary: () => lib.current }));

import { buy, iapAvailable, loadPlans, manage, restore } from "./iap";

const phase = (formattedPrice: string, micros: number) => ({ formattedPrice, priceAmountMicros: String(micros) });
const offer = (token: string, ...phases: ReturnType<typeof phase>[]) => ({ offerTokenAndroid: token, pricingPhasesAndroid: { pricingPhaseList: phases } });

const store = { products: [] as unknown[], owned: [] as unknown[], requests: [] as unknown[], finished: [] as unknown[], links: [] as unknown[] };

lib.current = {
  initConnection: async () => true,
  fetchProducts: async () => store.products,
  requestPurchase: async (r: unknown) => void store.requests.push(r),
  deepLinkToSubscriptions: async (o: unknown) => void store.links.push(o),
  restorePurchases: async () => undefined,
  getAvailablePurchases: async () => store.owned,
  getActiveSubscriptions: async () => [{ productId: PLAN_MONTHLY, isActive: true }],
  finishTransaction: async (a: unknown) => void store.finished.push(a),
};

beforeEach(() => {
  platform.OS = "android";
  Object.assign(store, {
    products: [
      { id: PLAN_MONTHLY, displayPrice: "Free", subscriptionOffers: [offer("trial-m", phase("Free", 0), phase("$5.99", 5_990_000)), offer("base-m", phase("$5.99", 5_990_000))] },
      { id: PLAN_ANNUAL, displayPrice: "$45.99", subscriptionOffers: [offer("base-a", phase("$45.99", 45_990_000))] },
    ],
    owned: [],
    requests: [],
    finished: [],
    links: [],
  });
});

describe("selling on Android", () => {
  it("is switched on", () => {
    expect(iapAvailable()).toBe(true);
  });

  it("shows both products at the price of the plain paid offer", async () => {
    expect(await loadPlans()).toEqual([
      { id: PLAN_ANNUAL, displayPrice: "$45.99" },
      { id: PLAN_MONTHLY, displayPrice: "$5.99" },
    ]);
  });

  it("reports the store as unreachable when Play has no offer to buy", async () => {
    store.products = [{ id: PLAN_MONTHLY, subscriptionOffers: [] }];
    await expect(loadPlans()).rejects.toThrow();
    await expect(buy(PLAN_MONTHLY)).rejects.toThrow();
    expect(store.requests).toEqual([]);
  });

  it("sends the Google Play request shape with the base offer token, never a free trial", async () => {
    await buy(PLAN_MONTHLY);
    expect(store.requests).toEqual([
      { request: { google: { skus: [PLAN_MONTHLY], subscriptionOffers: [{ sku: PLAN_MONTHLY, offerToken: "base-m" }] } }, type: "subs" },
    ]);
  });

  it("opens the Play subscriptions page for this app", async () => {
    await manage();
    expect(store.links).toEqual([{ packageNameAndroid: ANDROID_PACKAGE }]);
  });

  it("acknowledges a paid subscription that was missed, and leaves pending and finished ones alone", async () => {
    const missed = { productId: PLAN_MONTHLY, purchaseState: "purchased", isAcknowledgedAndroid: false };
    store.owned = [
      missed,
      { productId: PLAN_ANNUAL, purchaseState: "pending", isAcknowledgedAndroid: false },
      { productId: PLAN_ANNUAL, purchaseState: "purchased", isAcknowledgedAndroid: true },
      { productId: "com.other", purchaseState: "purchased", isAcknowledgedAndroid: false },
    ];
    const e = await restore();
    expect(store.finished).toEqual([{ purchase: missed, isConsumable: false }]);
    expect(e).toEqual({ until: null, open: true });
  });

  it("keeps the Apple request shape and manage call on an iPhone", async () => {
    platform.OS = "ios";
    await buy(PLAN_ANNUAL);
    await manage();
    expect(store.requests).toEqual([{ request: { apple: { sku: PLAN_ANNUAL } }, type: "subs" }]);
    expect(store.links).toEqual([{}]);
  });
});

describe("Play offer choice", () => {
  it("returns nothing for offers with no token, no phases or only free phases", () => {
    expect(playBaseOffer(undefined)).toBeNull();
    expect(playBaseOffer([offer("", phase("$1", 1)), offer("t"), offer("f", phase("Free", 0))])).toBeNull();
  });

  it("needs no acknowledgement when nothing is owned", () => {
    expect(needsAcknowledgement([])).toEqual([]);
  });
});
