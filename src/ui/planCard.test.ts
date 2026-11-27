import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// The card is drawn with the web build of React Native, which runs in a plain test process.
vi.mock("react-native", async () => await import("react-native-web"));
vi.mock("react-native-svg", () => {
  const stub = () => null;
  return { default: stub, Circle: stub, G: stub, Path: stub, Rect: stub };
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COPY } from "./copy";
import { PlanCard, type PlanCardProps } from "./PlanCard";

type El = ReactElement<{ children?: ReactNode; label?: string; onPress?: () => void; kind?: string }>;

/** Every element in a React tree, in order. Function components are opened so their output is walked too. */
function walk(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (isValidElement(node)) {
    const el = node as El;
    out.push(el);
    walk(el.props.children, out);
  }
  return out;
}

const base = (over: Partial<PlanCardProps> = {}): PlanCardProps => ({
  unlimited: false,
  left: 30,
  canSell: true,
  onUpgrade: () => undefined,
  onRestore: () => undefined,
  onManage: () => undefined,
  ...over,
});

const labelled = (props: PlanCardProps, label: string) => walk(PlanCard(props) as ReactNode).filter((e) => e.props.label === label);

describe("the Your plan card in Settings", () => {
  it("offers the upgrade control on a fresh free install, with zero labels used", () => {
    const found = labelled(base({ left: 30 }), COPY.plan.upgrade);
    expect(found.length).toBe(1);
    expect(COPY.plan.upgrade).toBe("See Unlimited plans");
  });

  it("offers it at every free count, from thirty left down to none", () => {
    for (const left of [30, 18, 1, 0]) expect(labelled(base({ left }), COPY.plan.upgrade).length).toBe(1);
  });

  it("offers it on platforms with no store too, where the paywall says the store cannot be reached", () => {
    expect(labelled(base({ canSell: false }), COPY.plan.upgrade).length).toBe(1);
  });

  it("opens the paywall when tapped", () => {
    let opened = 0;
    labelled(base({ onUpgrade: () => void (opened += 1) }), COPY.plan.upgrade)[0].props.onPress?.();
    expect(opened).toBe(1);
  });

  it("keeps Restore purchases beside it", () => {
    let restored = 0;
    const r = labelled(base({ onRestore: () => void (restored += 1) }), COPY.paywall.restore);
    expect(r.length).toBe(1);
    r[0].props.onPress?.();
    expect(restored).toBe(1);
  });

  it("shows the free count line", () => {
    const text = JSON.stringify(PlanCard(base({ left: 30 })));
    expect(text).toContain("Free plan. 30 of 30 free labels left.");
  });

  it("does not offer an upgrade to a subscriber, who gets Manage subscription instead", () => {
    const props = base({ unlimited: true, left: Infinity });
    expect(labelled(props, COPY.plan.upgrade).length).toBe(0);
    expect(labelled(props, COPY.plan.manage).length).toBe(1);
  });

  it("can be drawn to HTML with the control in it", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(createElement(PlanCard, base({ left: 30 })));
    expect(html).toContain("See Unlimited plans");
    expect(html).toContain("Restore purchases");
  });
});

describe("two taps from a fresh install to the paywall", () => {
  const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8");

  it("the queue opens Settings in one tap, and Settings opens the paywall in the second", () => {
    expect(read("app", "index.tsx")).toMatch(/\/settings/);
    const settings = read("app", "settings.tsx");
    expect(settings).toMatch(/onUpgrade=\{\(\) => router\.push\("\/paywall"\)\}/);
    expect(settings).toContain("<PlanCard");
  });

  it("the paywall is a registered route, and the print gate opens the same one", () => {
    expect(read("app", "_layout.tsx")).toContain('name="paywall"');
    expect(read("app", "print.tsx")).toContain('pathname: "/paywall"');
  });

  it("the paywall reads sensibly with the whole free count still unused", () => {
    expect(COPY.paywall.body(30, null)).toBe("Your first 30 printed labels are free and you have 30 left. LabelLeaf Unlimited removes the limit.");
    expect(COPY.paywall.body(0, null)).toContain("were free");
  });

  it("holds the build number at 2 with the version still 1.1.0", () => {
    const app = JSON.parse(readFileSync(join(__dirname, "..", "..", "app.json"), "utf8")).expo;
    expect(app.version).toBe("1.1.0");
    expect(app.ios.buildNumber).toBe("2");
  });
});
