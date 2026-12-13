import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

// THE PRINT SCREEN, DRAWN IN A PLAIN TEST PROCESS. This is the screen seam: the real Print screen, the
// real copy, and the real print gate, drawn with the web build of React Native. Button chrome is stubbed
// so the test can call the same press handler the grower taps. Effects do not run in this renderer, so
// no PDF is built and nothing prints. It proves what the grower sees and which door the print action
// opens. It is not a run on a phone.

vi.mock("react-native", async () => {
  const web = await vi.importActual<Record<string, unknown>>("react-native-web");
  return { ...web, Platform: { OS: "android", select: (o: Record<string, unknown>) => o.android ?? o.default } };
});
vi.mock("react-native-svg", () => {
  const stub = () => null;
  return { default: stub, Circle: stub, G: stub, Path: stub, Rect: stub };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children }));

const nav = vi.hoisted(() => ({ pushed: [] as unknown[] }));
vi.mock("expo-router", () => ({ router: { push: (p: unknown) => void nav.pushed.push(p) }, useLocalSearchParams: () => ({}) }));

const app = vi.hoisted(() => ({
  state: {
    queue: [
      { id: "a", line1: "Hoya carnosa", line2: "Krimson Queen" },
      { id: "b", line1: "Begonia maculata", line2: "" },
    ],
    settings: { templateId: "avery8257" },
    offsets: {} as Record<string, unknown>,
  },
}));
vi.mock("../state/AppState", () => ({ useApp: () => ({ state: app.state, setTemplate: () => undefined }) }));

const plan = vi.hoisted(() => ({ left: 30, unlimited: false, held: 0 }));
vi.mock("../state/Purchases", () => ({
  usePurchases: () => ({
    counter: { used: 30 - plan.left },
    unlimited: plan.unlimited,
    left: plan.left,
    countLabels: () => undefined,
    followPrint: () => undefined,
    held: plan.held,
  }),
}));

// The fit check reads fonts through pdf.js. It does not change the layer this test covers.
vi.mock("../pdf/preview", () => ({ fitProblems: async () => [] }));
const printed = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../services/output", () => ({
  printPdf: async () => {
    printed.calls += 1;
    return { kind: "done" };
  },
}));

const buttons = vi.hoisted(() => ({ list: [] as { label?: string; onPress?: () => unknown; disabled?: boolean }[] }));
vi.mock("../ui/components", async () => {
  const React = await import("react");
  const h = React.createElement;
  const box = (tag: string) => (props: { children?: unknown }) => h(tag, null, props.children as never);
  const Button = (props: { label?: string; onPress?: () => unknown; disabled?: boolean }) => {
    buttons.list.push(props);
    return h("button", { disabled: props.disabled ? "" : undefined }, props.label);
  };
  return {
    Band: box("div"),
    Body: box("p"),
    Button,
    Card: box("div"),
    CardTitle: box("h3"),
    Heading: box("h2"),
    LabelPreview: () => h("i", null, "preview"),
    LegendItem: () => null,
    Note: box("p"),
    PressableCard: box("div"),
    RadioDot: () => null,
    RichBody: () => null,
    Segmented: () => null,
    SheetDiagram: () => null,
  };
});

import PrintScreen from "../app/print";
import { COPY } from "./copy";
import { TEMPLATES } from "../core/templates";

async function draw(): Promise<string> {
  buttons.list.length = 0;
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(createElement(PrintScreen));
}

function control(label: string) {
  const found = buttons.list.find((b) => b.label === label);
  if (!found) throw new Error(`no control labelled ${label}`);
  return found;
}

describe("the Print screen on Android, free plan", () => {
  it("offers both Avery sheets and never types a price", async () => {
    const html = await draw();
    expect(html).toContain(TEMPLATES.avery8257.name);
    expect(html).toContain(TEMPLATES.avery5160.name);
    expect(html).toContain(TEMPLATES.avery8257.stock);
    expect(html).toContain(TEMPLATES.avery5160.stock);
    expect(html).not.toMatch(/\$\s?\d/);
  });

  it("draws the whole 30 slot grid", async () => {
    const html = await draw();
    for (const slot of [1, 2, 3, 4, 28, 29, 30]) expect(html).toContain(`Slot ${slot}`);
    expect((html.match(/Slot \d+/g) ?? []).length).toBe(30);
  });

  it("says how many free labels are left and what the run will do", async () => {
    const html = await draw();
    expect(html).toContain(COPY.print.freeLeft(30));
    expect(html).toContain(COPY.print.plan(2, 1, 0));
  });

  it("asks for calibration first and offers the unchecked print label", async () => {
    const html = await draw();
    expect(html).toContain(COPY.print.calibrateFirstTitle);
    expect(control(COPY.print.buttonUnchecked).disabled).toBeFalsy();
  });

  it("opens the paywall and prints nothing when the run does not fit the free count", async () => {
    plan.left = 1;
    nav.pushed.length = 0;
    const before = printed.calls;
    await draw();
    await control(COPY.print.buttonUnchecked).onPress?.();
    expect(nav.pushed).toEqual([{ pathname: "/paywall", params: { needed: "2" } }]);
    expect(printed.calls).toBe(before);
    plan.left = 30;
  });

  it("refuses to print while an earlier Android job still holds labels", async () => {
    plan.left = 2;
    plan.held = 1;
    nav.pushed.length = 0;
    const before = printed.calls;
    await draw();
    await control(COPY.print.buttonUnchecked).onPress?.();
    expect(printed.calls).toBe(before);
    expect(nav.pushed).not.toContainEqual(expect.objectContaining({ pathname: "/paywall" }));
    expect(COPY.print.waiting).toContain("still waiting");
    plan.left = 30;
    plan.held = 0;
  });

  it("offers the checked button and the calibrate route once this sheet has saved numbers", async () => {
    app.state.offsets = { avery8257: { xIn: 0, yIn: 0 } };
    const html = await draw();
    expect(html).toContain(COPY.print.button);
    expect(html).toContain(COPY.print.calibrate);
    expect(html).not.toContain(COPY.print.buttonUnchecked);
    app.state.offsets = {};
  });
});
