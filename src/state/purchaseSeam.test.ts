import { beforeEach, describe, expect, it, vi } from "vitest";

// THE PROVIDER TO PAYWALL SEAM. A purchase the store refuses has to reach the screen, and the clear answer
// the error path asks the store for by itself must not erase it. This file drives the real store listener
// (src/services/iap.ts) into the real state rule (purchaseFailure) and the real notice the paywall shows
// (purchaseNotice), with a store that answers a refusal and then a clear, empty list.
//
// LIMIT, said plainly: this repo has no DOM renderer (no jsdom, no test renderer), so the provider
// component itself is not mounted. The three things the provider does are held here: it keeps
// purchaseFailure state, it sends "refused" from the listener, and it clears on a new attempt or an active
// plan. paywallNotice.test.ts draws the real Paywall over the same notice, so both ends of the seam run.

const platform = vi.hoisted(() => ({ OS: "android" }));
const lib = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const seen = vi.hoisted(() => ({ fire: (_e: unknown) => undefined as void, activeCalls: 0 }));

vi.mock("react-native", () => ({
  Platform: platform,
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItem: () => null,
  setItem: () => undefined,
}));
vi.mock("../services/storeLibrary", () => ({ iapLibrary: () => lib.current }));

import { NO_PURCHASE, PLAN_MONTHLY, isEntitled, purchaseState, type PurchaseEvent, type PurchaseState } from "../core/entitlement";
import { startIap } from "../services/iap";
import { COPY, purchaseNotice } from "../ui/copy";

const settle = () => new Promise((r) => setTimeout(r, 0));

/** A store that can answer, and whose clear answer is the given list of active subscriptions. */
function storeWith(subs: unknown[]) {
  seen.activeCalls = 0;
  lib.current = {
    initConnection: async () => true,
    purchaseUpdatedListener: () => ({ remove: () => undefined }),
    purchaseErrorListener: (f: (e: unknown) => void) => {
      seen.fire = f;
      return { remove: () => undefined };
    },
    endConnection: async () => undefined,
    getAvailablePurchases: async () => [],
    getActiveSubscriptions: async () => {
      seen.activeCalls += 1;
      return subs;
    },
  };
}

/**
 * The provider, with the React shell left out. Every line here is one line of PurchasesProvider: it holds
 * purchaseState, and it sends each store answer and each refusal to it. The provider keeps no purchase
 * logic of its own, so a regression in the clearing rule has to break this reducer and this test.
 */
function provider() {
  let state: PurchaseState = NO_PURCHASE;
  const dispatch = (event: PurchaseEvent) => {
    state = purchaseState(state, event);
  };
  const stop = startIap(
    (entitlement) => dispatch({ type: "answer", entitlement }),
    (outcome) => dispatch({ type: "refused", outcome })
  );
  return {
    stop,
    send: dispatch,
    error: () => state.error,
    notice: () => purchaseNotice(state.error),
    entitlement: () => state.entitlement,
  };
}

beforeEach(() => {
  platform.OS = "android";
});

describe("a purchase the store refuses", () => {
  it("is shown at once, and the clear store answer it asks for does not erase it", async () => {
    storeWith([]);
    const p = provider();
    await settle();
    const asked = seen.activeCalls;

    seen.fire({ code: "E_DEVELOPER_ERROR", message: "Billing is not available" });

    // Read before any timer runs: the screen has the message the moment the listener fires.
    expect(p.error()).toBe("store");
    expect(p.notice()).toBe(COPY.paywall.buyFailed);

    // The error path asks the store by itself. That clear, empty answer arrives, and grants nothing.
    await settle();
    expect(seen.activeCalls).toBeGreaterThan(asked);
    expect(p.entitlement()).toEqual({ until: null });

    // The message survives the answer it caused. This is the blocker: it used to be cleared here.
    expect(p.error()).toBe("store");
    expect(p.notice()).toBe(COPY.paywall.buyFailed);
    p.stop();
  });

  it("stays after a second clear answer, and a new attempt clears it", async () => {
    storeWith([]);
    const p = provider();
    await settle();

    seen.fire({ code: "E_UNKNOWN", message: "Something else went wrong" });
    await settle();
    expect(p.notice()).toBe(COPY.paywall.buyFailed);

    p.send({ type: "attempt" });
    expect(p.error()).toBeNull();
    expect(p.notice()).toBeNull();
    p.stop();
  });

  it("is cleared by a plan that is now active, so a stale message never sits over a paid account", async () => {
    storeWith([{ productId: PLAN_MONTHLY, isActive: true }]);
    const p = provider();
    await settle();

    seen.fire({ code: "E_UNKNOWN", message: "Something else went wrong" });
    await settle();

    expect(isEntitled(p.entitlement(), Date.now())).toBe(true);
    expect(p.notice()).toBeNull();
    p.stop();
  });

  it("names a missing plan as gone, and keeps saying so after the store answers", async () => {
    storeWith([]);
    const p = provider();
    await settle();

    seen.fire({ message: "Google Play sent no offer for this plan" });
    expect(p.error()).toBe("noPlan");
    expect(p.notice()).toBe(COPY.paywall.planGone);

    await settle();
    expect(p.notice()).toBe(COPY.paywall.planGone);
    expect(p.notice()).not.toBe(COPY.paywall.buyFailed);
    p.stop();
  });

  it("says nothing at all when the grower cancels, and nothing is stored", async () => {
    storeWith([]);
    const p = provider();
    await settle();

    seen.fire({ code: "E_USER_CANCELLED", message: "User canceled" });
    await settle();

    expect(p.error()).toBeNull();
    expect(p.notice()).toBeNull();
    p.stop();
  });

  it("never grants anything from the refusal itself, on a store that stays empty", async () => {
    storeWith([]);
    const p = provider();
    await settle();

    seen.fire({ code: "E_DEVELOPER_ERROR", message: "Billing is not available" });
    await settle();

    expect(isEntitled(p.entitlement(), Date.now())).toBe(false);
    expect(p.entitlement()).toEqual({ until: null });
    p.stop();
  });
});

describe("the purchase state rule on its own", () => {
  const base: PurchaseState = { error: null, entitlement: { until: null } };

  it("keeps the last refusal, ignores a cancel, and clears on attempt and on an active plan", () => {
    expect(purchaseState(base, { type: "refused", outcome: "store" }).error).toBe("store");
    expect(purchaseState({ ...base, error: "store" }, { type: "refused", outcome: "noPlan" }).error).toBe("noPlan");
    expect(purchaseState({ ...base, error: "store" }, { type: "refused", outcome: "cancelled" }).error).toBe("store");
    expect(purchaseState({ ...base, error: "noPlan" }, { type: "attempt" }).error).toBeNull();
    expect(purchaseState({ ...base, error: "store" }, { type: "answer", entitlement: { open: true, until: null } }).error).toBeNull();
  });

  it("a clear answer that grants nothing cannot clear the refusal, however often it arrives", () => {
    let s = purchaseState(base, { type: "refused", outcome: "store" });
    for (let i = 0; i < 5; i++) s = purchaseState(s, { type: "answer", entitlement: { until: null } });
    expect(s.error).toBe("store");
    expect(s.entitlement).toEqual({ until: null });
  });

  it("maps both failures to copy, and a cancel or nothing to no notice", () => {
    expect(purchaseNotice("store")).toBe(COPY.paywall.buyFailed);
    expect(purchaseNotice("noPlan")).toBe(COPY.paywall.planGone);
    expect(purchaseNotice("cancelled")).toBeNull();
    expect(purchaseNotice(null)).toBeNull();
  });
});
