import {
  Fraunces_400Regular_Italic,
  Fraunces_500Medium,
  Fraunces_600SemiBold,
} from "@expo-google-fonts/fraunces";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useState } from "react";
import { Alert, Platform, View } from "react-native";
import { AppStateProvider, useApp } from "../state/AppState";
import { gateOpen, recoveryMessage } from "../state/gate";
import { PurchasesProvider, usePurchases } from "../state/Purchases";
import { COPY } from "../ui/copy";
import { Mark } from "../ui/icons";
import { theme, type } from "../ui/theme";

// Keep the splash up while the fonts load. See the note in RootLayout.
SplashScreen.preventAutoHideAsync().catch(() => {});
const FONT_WAIT_MS = 2500;

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Fraunces_400Regular_Italic,
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  // On Android, text that was measured in the system font keeps its old width
  // when a custom font arrives later, and the last letters get clipped. So
  // nothing is drawn until the fonts are ready. The splash covers the wait, and
  // the wait is capped, so a font that never loads cannot trap the app on the
  // splash. If the fonts do arrive after the cap, the navigator is rebuilt
  // (see the key below) so every piece of text is measured again.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), FONT_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  const ready = loaded || !!error || waited;

  return (
    <AppStateProvider>
      <PurchasesProvider>
      <Gate fontsReady={ready}>
        <>
          <StatusBar style="dark" />
          <Stack
            key={loaded ? "fonts" : "system"}
            screenOptions={{
              headerStyle: { backgroundColor: theme.bg },
              headerTintColor: theme.accentDark,
              headerTitleStyle: type.headerTitle,
              headerShadowVisible: false,
              contentStyle: { backgroundColor: theme.bg },
            }}
          >
            <Stack.Screen
              name="index"
              options={{
                title: COPY.queue.title,
                headerLeft: () => (
                  <View style={{ marginLeft: Platform.OS === "web" ? 16 : 0 }}>
                    <Mark size={26} />
                  </View>
                ),
              }}
            />
            <Stack.Screen name="add" options={{ title: COPY.add.titleNew, presentation: "modal" }} />
            <Stack.Screen name="cuttings" options={{ title: COPY.cuttings.title, presentation: "modal" }} />
            <Stack.Screen name="print" options={{ title: COPY.print.title }} />
            <Stack.Screen name="paywall" options={{ title: COPY.paywall.title, presentation: "modal" }} />
            <Stack.Screen name="calibrate" options={{ title: COPY.calibrate.title }} />
            <Stack.Screen name="settings" options={{ title: COPY.settings.title }} />
          </Stack>
        </>
      </Gate>
      </PurchasesProvider>
    </AppStateProvider>
  );
}

/**
 * Nothing is drawn until the fonts, the saved list and both copies of the free count are read. Without
 * that, a screen could open on an empty list or a count of zero and then jump, or save over real work.
 * It also tells the grower once if the saved list could not be read, and once if saving fails.
 */
function Gate({ fontsReady, children }: { fontsReady: boolean; children: React.ReactNode }) {
  const { ready, loadStatus, dropped, saveFailed } = useApp();
  const { countsReady } = usePurchases();
  const open = gateOpen({ fontsReady, ready, countsReady });

  useEffect(() => {
    if (open) SplashScreen.hideAsync().catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const body = recoveryMessage(loadStatus, dropped);
    if (body) Alert.alert(COPY.recovery.title, body, [{ text: COPY.recovery.ok }]);
  }, [open, loadStatus, dropped]);

  useEffect(() => {
    if (saveFailed) Alert.alert(COPY.recovery.title, COPY.recovery.saveFailed, [{ text: COPY.recovery.ok }]);
  }, [saveFailed]);

  return open ? <>{children}</> : null;
}
