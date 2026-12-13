import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// THE PAYWALL END OF THE SEAM. The real Paywall is drawn with the web build of React Native, with the
// provider's purchase state handed in. Effects do NOT run in this renderer, so a message in the output can
// only come from the state read at render time. That is the property the repair needs: a refusal cannot be
// missed because a re-render or a store answer came first. It is not a run on a phone.

vi.mock("react-native", async () => {
  const web = await vi.importActual<Record<string, unknown>>("react-native-web");
  return { ...web, Platform: { OS: "android", select: (o: Record<string, unknown>) => o.android ?? o.default } };
});
vi.mock("react-native-svg", () => {
  const stub = () => null;
  return { default: stub, Circle: stub, G: stub, Path: stub, Rect: stub };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children }));
vi.mock("expo-router", () => ({
  router: { back: () => undefined, push: () => undefined },
  useLocalSearchParams: () => ({}),
}));

const seam = vi.hoisted(() => ({ error: null as string | null, cleared: 0 }));

vi.mock("../state/Purchases", () => ({
  usePurchases: () => ({
    unlimited: false,
    left: 7,
    purchaseError: seam.error,
    clearPurchaseError: () => void (seam.cleared += 1),
    setEntitlement: () => undefined,
  }),
}));

// The store is reachable here, so the paywall is in its normal state. The plans are not used: effects do not
// run, so the list stays null. Nothing pays anything.
vi.mock("../services/iap", () => ({
  iapAvailable: () => true,
  loadPlans: async () => [],
  buy: async () => undefined,
  restore: async () => ({ until: null }),
}));

vi.mock("../ui/components", async () => {
  const React = await import("react");
  const h = React.createElement;
  const box = (tag: string) => (props: { children?: unknown }) => h(tag, null, props.children as never);
  const Button = (props: { label?: string; disabled?: boolean }) => h("button", { disabled: props.disabled ? "" : undefined }, props.label);
  return {
    Band: box("div"),
    Body: box("p"),
    Button,
    Card: box("div"),
    CardTitle: box("h3"),
    Heading: box("h2"),
    Note: box("p"),
    RichBody: () => null,
  };
});

import Paywall from "../app/paywall";
import { COPY } from "./copy";

async function draw(): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(createElement(Paywall));
}

beforeEach(() => {
  seam.error = null;
});

describe("the paywall says what happened to a purchase", () => {
  it("says the purchase did not go through when the store refused it", async () => {
    seam.error = "store";
    const html = await draw();
    expect(html).toContain(COPY.paywall.buyFailed);
    expect(html).not.toContain(COPY.paywall.planGone);
  });

  it("says the plan is gone when the store sent no plan to buy", async () => {
    seam.error = "noPlan";
    const html = await draw();
    expect(html).toContain(COPY.paywall.planGone);
    expect(html).not.toContain(COPY.paywall.buyFailed);
  });

  it("says nothing when no purchase failed", async () => {
    const html = await draw();
    expect(html).not.toContain(COPY.paywall.buyFailed);
    expect(html).not.toContain(COPY.paywall.planGone);
  });

  it("keeps the screen honest: no typed price, and the free count is still named", async () => {
    seam.error = "store";
    const html = await draw();
    expect(html).not.toMatch(/\$\s?\d/);
    expect(html).not.toMatch(/\d+[.,]\d{2}/);
    expect(html).toContain("7 left");
  });
});
