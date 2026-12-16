import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { TEMPLATE_ORDER, TEMPLATES, isPrintable, resolveOffsets } from "../core/templates";
import { planRun, slotStates, type SlotState } from "../picker/slots";
import { buildLabelPdf } from "../pdf/sheet";
import { fitProblems } from "../pdf/preview";
import { toLabelContent } from "../queue/queue";
import { addLabels, printGate, labelsInRun } from "../core/counter";
import { recordPrint } from "../core/printJobs";
import { printPdf } from "../services/output";
import { usePurchases } from "../state/Purchases";
import { useApp } from "../state/AppState";
import {
  Band,
  Body,
  Button,
  Card,
  CardTitle,
  Heading,
  LabelPreview,
  LegendItem,
  Note,
  PressableCard,
  RadioDot,
  RichBody,
  Segmented,
  SheetDiagram,
} from "../ui/components";
import { COPY, printSizeParts } from "../ui/copy";
import { fonts, radius, shadow, theme, type } from "../ui/theme";

export default function PrintScreen() {
  const { state, setTemplate } = useApp();
  const { counter, unlimited, left, countLabels, followPrint, held } = usePurchases();
  const template = TEMPLATES[state.settings.templateId];
  const printable = isPrintable(template);
  const offsets = resolveOffsets(template, state.offsets[template.id]);
  // A sheet counts as checked once the grower has saved or moved its alignment numbers.
  const checked = state.offsets[template.id] !== undefined;

  const [mode, setMode] = useState<"all" | "one">("all");
  const [oneId, setOneId] = useState<string | null>(state.queue[0]?.id ?? null);
  const [startSlot, setStartSlot] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [qty, setQty] = useState(1);
  const [limit, setLimit] = useState<number | null>(null);
  const items = useMemo(() => {
    const base = mode === "all" ? state.queue : Array.from({ length: qty }, () => state.queue.find((e) => e.id === oneId)).filter((e): e is NonNullable<typeof e> => !!e);
    return limit !== null ? base.slice(0, limit) : base;
  }, [mode, oneId, qty, limit, state.queue]);
  // A change to the choices clears any earlier "print what fits" cut.
  useEffect(() => setLimit(null), [mode, oneId, qty, state.queue.length]);

  const [runWarn, setRunWarn] = useState({ tooLong: 0, chars: 0 });
  useEffect(() => {
    let live = true;
    if (!isPrintable(template) || items.length === 0) {
      setRunWarn({ tooLong: 0, chars: 0 });
      return;
    }
    fitProblems(template.id, items.map(toLabelContent))
      .then((p) => live && setRunWarn({ tooLong: p.filter((k) => k.includes("too_long")).length, chars: p.filter((k) => k.includes("characters")).length }))
      .catch(() => live && setRunWarn({ tooLong: 0, chars: 0 }));
    return () => {
      live = false;
    };
  }, [items, template]);

  const fullCount = mode === "all" ? state.queue.length : qty;
  const wouldPass = unlimited || labelsInRun(fullCount) <= left;
  const canFitSome = !unlimited && !wouldPass && left > 0 && limit === null;
  const perSheet = template.labelsPerSheet;
  const plan = useMemo(() => planRun(startSlot, items.length, perSheet), [startSlot, items.length, perSheet]);
  const columns = template.layout?.columns ?? 3;
  const firstSheet = plan.sheets[0];

  async function doPrint() {
    setError("");
    // The one gate. A run that does not fit the free count opens the paywall and prints nothing.
    const labels = labelsInRun(items.length);
    const gate = printGate(counter, unlimited, labels);
    if (!gate.allowed) {
      router.push({ pathname: "/paywall", params: { needed: String(gate.needed) } });
      return;
    }
    // The run fits the count, but an Android job still waiting at the printer is holding some of it.
    if (!printGate(addLabels(counter, held), unlimited, labels).allowed) {
      setError(COPY.print.waiting);
      return;
    }
    setBusy(true);
    try {
      const built = await buildLabelPdf({ template, offsets, items: items.map(toLabelContent), startSlot: plan.startSlot });
      // A free run is counted, so its iPhone dialog hides copies and page range. A subscriber keeps them.
      const result = await printPdf(built.bytes, {
        perPage: plan.sheets.map((s) => s.filledSlots.length),
        countedFree: !unlimited,
      });
      // Counted only for a finished print. On an iPhone that is now. On Android the job is followed and
      // counted if and when it completes.
      recordPrint(result, labels, { count: (n) => countLabels(n), follow: followPrint });
    } catch {
      setError(COPY.print.failed);
    } finally {
      setBusy(false);
    }
  }

  const rows: number[][] = [];
  for (let i = 0; i < perSheet; i += columns) rows.push(Array.from({ length: Math.min(columns, perSheet - i) }, (_, k) => i + k + 1));
  const states: SlotState[] = slotStates(plan, 0);

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.body}>
        <Heading first>{COPY.print.template}</Heading>
        {TEMPLATE_ORDER.map((id) => {
          const t = TEMPLATES[id];
          const selected = id === template.id;
          return (
            <PressableCard key={id} role="radio" selected={selected} onPress={() => setTemplate(id)}>
              <View style={styles.templateRow}>
                <RadioDot selected={selected} />
                <View style={styles.templateText}>
                  <Text style={styles.templateName}>{t.name}</Text>
                  <Note>{t.stock}</Note>
                  {!isPrintable(t) && <Note tone="warn">{COPY.print.notReady}</Note>}
                </View>
                <SheetDiagram selected={selected} />
              </View>
            </PressableCard>
          );
        })}

        {printable && (
          <>
            <View style={styles.mode}>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { key: "all", label: COPY.print.whole },
                  { key: "one", label: COPY.print.one },
                ]}
              />
            </View>

            {mode === "one" && (
              <View style={styles.oneList}>
                <Note>{COPY.print.pickOne}</Note>
                <View style={styles.oneGap} />
                {state.queue.map((e) => (
                  <Pressable key={e.id} onPress={() => setOneId(e.id)} accessibilityRole="radio" accessibilityState={{ selected: e.id === oneId }}>
                    <LabelPreview compact face={template.id} line1={e.line1} line2={e.line2} mark={e.mark ? (e.motherCode ? `${e.motherCode} ${e.mark}` : e.mark) : undefined} selected={e.id === oneId} />
                  </Pressable>
                ))}
              </View>
            )}

            {mode === "one" && (
              <View style={styles.oneList}>
                <Heading>{COPY.print.quantity}</Heading>
                <Note>{COPY.print.quantityHelp}</Note>
                <View style={styles.qtyRow}>
                  <Button small kind="secondary" label="Fewer" disabled={qty <= 1} onPress={() => setQty((q) => Math.max(1, q - 1))} />
                  <Text style={[type.section, styles.qtyNum]}>{qty}</Text>
                  <Button small kind="secondary" label="More" disabled={qty >= 99} onPress={() => setQty((q) => Math.min(99, q + 1))} />
                </View>
              </View>
            )}

            <Heading>{COPY.print.start}</Heading>
            <Note>{COPY.print.startHelp}</Note>
            <View style={styles.paper}>
              {rows.map((row, r) => (
                <View key={r} style={styles.gridRow}>
                  {row.map((slot) => {
                    const st = states[slot - 1];
                    const chosen = slot === plan.startSlot;
                    return (
                      <Pressable
                        key={slot}
                        accessibilityRole="button"
                        accessibilityLabel={`Slot ${slot}`}
                        accessibilityState={{ selected: chosen }}
                        onPress={() => setStartSlot(slot)}
                        style={[
                          styles.slot,
                          st === "fill" ? styles.slotFill : st === "blank" ? styles.slotBlank : styles.slotIdle,
                          chosen && styles.slotChosen,
                        ]}
                      >
                        <Text style={[type.slot, chosen && { fontFamily: fonts.bodySemi, color: theme.clay }]}>{slot}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
            <View style={styles.legend}>
              <LegendItem label={COPY.print.legendBlank} fill={theme.blank} />
              <LegendItem label={COPY.print.legendFill} fill={theme.fill} />
              <LegendItem label={COPY.print.legendEmpty} fill={theme.slotIdle} dashed />
            </View>

            <Band style={styles.plan}>
              <Body>{items.length > 0 && firstSheet ? COPY.print.plan(items.length, plan.startSlot, firstSheet.blankSlots.length) : COPY.print.noLabels}</Body>
            </Band>
            {plan.warning ? <Note tone="warn">{plan.warning}</Note> : null}

            <Card style={styles.tip}>
              <CardTitle>{COPY.print.tipTitle}</CardTitle>
              <View style={styles.tipText}>
                <Body>{COPY.print.tip}</Body>
              </View>
            </Card>

            {!checked ? (
              <Card style={styles.tip}>
                <CardTitle>{COPY.print.calibrateFirstTitle}</CardTitle>
                <View style={styles.tipText}>
                  <Body>{COPY.print.calibrateFirst}</Body>
                </View>
                <View style={styles.tipText}>
                  <Button tall label={COPY.print.calibrateFirstButton} onPress={() => router.push("/calibrate")} />
                </View>
              </Card>
            ) : null}
            {runWarn.tooLong > 0 ? <Note tone="warn">{COPY.print.tooLongRun(runWarn.tooLong)}</Note> : null}
            {runWarn.chars > 0 ? <Note tone="warn">{COPY.print.charsRun(runWarn.chars)}</Note> : null}
            {error ? <Note tone="warn">{error}</Note> : null}
            {canFitSome ? (
              <Card style={styles.tip}>
                <View style={styles.tipText}>
                  <Body>{COPY.print.fitHelp(fullCount, left)}</Body>
                </View>
                <View style={styles.tipText}>
                  <Button kind="secondary" label={COPY.print.fitFirst(left)} onPress={() => setLimit(left)} />
                </View>
              </Card>
            ) : null}
            {limit !== null ? <Note>{COPY.print.fitHelp(fullCount, left)}</Note> : null}
            <Band tone="warn" style={styles.actual}>
              <RichBody parts={printSizeParts(Platform.OS)} />
            </Band>
            {!unlimited ? <Note>{COPY.print.freeLeft(left)}</Note> : null}
            <Button
              tall={checked}
              kind={checked ? "primary" : "secondary"}
              label={busy ? COPY.print.working : checked ? COPY.print.button : COPY.print.buttonUnchecked}
              disabled={busy || items.length === 0}
              onPress={doPrint}
            />
            <View style={styles.gap} />
            {checked ? <Button kind="secondary" label={COPY.print.calibrate} onPress={() => router.push("/calibrate")} /> : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  body: { padding: 16, paddingBottom: 32 },
  templateRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  templateText: { flex: 1 },
  templateName: { ...type.section, fontSize: 17, marginBottom: 2 },
  mode: { marginTop: 8, marginBottom: 4 },
  oneList: { marginTop: 12 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 8 },
  qtyNum: { minWidth: 36, textAlign: "center" },
  oneGap: { height: 8 },
  // The sheet itself: warm paper with a softer, wider shadow than other cards.
  paper: {
    backgroundColor: theme.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 14,
    marginTop: 12,
    ...shadow.paper,
  },
  gridRow: { flexDirection: "row", gap: 6, marginBottom: 6 },
  slot: { flex: 1, height: 48, borderRadius: radius.slot, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "transparent" },
  slotFill: { backgroundColor: theme.fill },
  slotBlank: { backgroundColor: theme.blank },
  slotIdle: { backgroundColor: theme.slotIdle, borderStyle: "dashed", borderColor: theme.borderStrong },
  slotChosen: { borderWidth: 3, borderColor: theme.clay, borderStyle: "solid" },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8, marginTop: 14, marginBottom: 14 },
  plan: { marginBottom: 12 },
  tip: { marginTop: 4 },
  tipText: { marginTop: 6 },
  actual: { marginTop: 4, marginBottom: 16 },
  gap: { height: 12 },
});
