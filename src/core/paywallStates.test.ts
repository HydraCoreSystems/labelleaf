import { describe, expect, it } from "vitest";
import { PLAN_ANNUAL, PLAN_MONTHLY, classifyBuyError, missingPlans } from "./entitlement";
import { readFileSync } from "node:fs";

describe("paywall states", () => {
  it("a cancel is a cancel, whatever shape the library throws", () => {
    expect(classifyBuyError({ code: "user-cancelled" })).toBe("cancelled");
    expect(classifyBuyError({ code: "E_USER_CANCELLED" })).toBe("cancelled");
    expect(classifyBuyError(new Error("User canceled the purchase"))).toBe("cancelled");
  });
  it("a plan Play did not offer is its own state", () => {
    expect(classifyBuyError(new Error("Google Play sent no offer for this plan"))).toBe("noPlan");
  });
  it("anything else is a store failure", () => {
    expect(classifyBuyError(new Error("network down"))).toBe("store");
    expect(classifyBuyError(undefined)).toBe("store");
  });
  it("names the plan the store left out", () => {
    expect(missingPlans([{ id: PLAN_ANNUAL }])).toEqual([PLAN_MONTHLY]);
    expect(missingPlans([{ id: PLAN_ANNUAL }, { id: PLAN_MONTHLY }])).toEqual([]);
  });
  it("the paywall screen uses the classifier and the missing plan note", () => {
    const src = readFileSync(new URL("../app/paywall.tsx", import.meta.url), "utf8");
    expect(src).toContain("classifyBuyError");
    expect(src).toContain("COPY.paywall.planMissing");
  });
});
