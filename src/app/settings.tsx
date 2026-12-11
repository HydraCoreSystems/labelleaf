import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CULTIVARS, KEW, coveredGenera } from "../data";
import { router } from "expo-router";
import { useApp } from "../state/AppState";
import { usePurchases } from "../state/Purchases";
import { isEntitled } from "../core/entitlement";
import { iapAvailable, manage, restore } from "../services/iap";
import { buildBackup, readBackup } from "../storage/backup";
import { Body, Button, Caption, Card, Heading, Input, Note, Pill } from "../ui/components";
import { COPY } from "../ui/copy";
import { PlanCard } from "../ui/PlanCard";
import { fonts, space, theme } from "../ui/theme";

export default function SettingsScreen() {
  const { state, setUsualGenus, replaceAll } = useApp();
  const [pasted, setPasted] = useState("");
  const [backupNote, setBackupNote] = useState("");
  const kewGenera = coveredGenera(KEW);
  const registerGenera = coveredGenera(CULTIVARS);
  const { unlimited, left, setEntitlement } = usePurchases();
  const [note, setNote] = useState("");

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Card style={styles.group}>
          <Heading first rule>{COPY.settings.benchTitle}</Heading>
          <Body style={styles.label}>{COPY.settings.usualGenus}</Body>
          <Input
            value={state.settings.usualGenus}
            onChangeText={setUsualGenus}
            placeholder={COPY.settings.usualGenusPlaceholder}
            autoCapitalize="words"
            autoCorrect={false}
          />
          <View style={styles.help}>
            <Note>{COPY.settings.usualGenusHelp}</Note>
          </View>
        </Card>

        <Card style={styles.group}>
          <Heading first rule>{COPY.settings.guidanceTitle}</Heading>
          <Body>{COPY.settings.guidance}</Body>
        </Card>

        <Card style={styles.group}>
          <Heading first rule>{COPY.settings.dataTitle}</Heading>
          {kewGenera.length ? (
            <>
              <View style={styles.pills}>
                {kewGenera.map((g) => (
                  <Pill key={g} label={g} />
                ))}
              </View>
              <Caption style={styles.version}>{COPY.settings.kewVersion(KEW.version)}</Caption>
            </>
          ) : (
            <Body>{COPY.settings.kewNone}</Body>
          )}
          {registerGenera.length ? (
            <View style={styles.register}>
              <Body>{COPY.settings.registerSome(registerGenera)}</Body>
            </View>
          ) : null}
        </Card>

        <PlanCard
          unlimited={unlimited}
          left={left}
          canSell={iapAvailable()}
          note={note}
          onUpgrade={() => router.push("/paywall")}
          onManage={() => void manage().catch(() => undefined)}
          onRestore={() => {
            setNote("");
            restore()
              .then((e) => {
                setEntitlement(e);
                if (!isEntitled(e, Date.now())) setNote(COPY.paywall.nothingToRestore);
              })
              .catch(() => setNote(COPY.paywall.storeDown));
          }}
        />

        <Card style={styles.group}>
          <Heading first rule>{COPY.settings.backupTitle}</Heading>
          <Body>{COPY.settings.backupHelp}</Body>
          <Button
            kind="secondary"
            label={COPY.settings.backupExport}
            onPress={() => {
              import("../services/output").then((o) => o.shareBackup(buildBackup(state, Date.now()), COPY.settings.backupTitle)).catch(() => setBackupNote(COPY.settings.backupFailed));
            }}
          />
          <Body style={styles.label}>{COPY.settings.backupImportHelp}</Body>
          <Input value={pasted} onChangeText={setPasted} placeholder={COPY.settings.backupImportPlaceholder} multiline />
          <Button
            kind="secondary"
            label={COPY.settings.backupImport}
            onPress={() => {
              const r = readBackup(pasted);
              if (!r.ok) {
                setBackupNote(r.reason === "newer" ? COPY.settings.backupNewer : COPY.settings.backupBad);
                return;
              }
              replaceAll(r.state);
              setPasted("");
              setBackupNote(COPY.settings.backupDone(r.state.queue.length) + (r.dropped ? COPY.settings.backupDropped(r.dropped) : ""));
            }}
          />
          {backupNote ? <Note>{backupNote}</Note> : null}
        </Card>

        <Text style={styles.privacy}>{COPY.settings.privacy}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  body: { padding: 16, paddingBottom: 32 },
  group: { marginBottom: space.group },
  label: { marginBottom: 8 },
  help: { marginTop: 8 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  version: { marginTop: 12 },
  register: { marginTop: 16 },
  privacy: { fontFamily: fonts.displayItalic, fontSize: 14, lineHeight: 20, color: theme.muted, textAlign: "center", marginTop: 4 },
});
