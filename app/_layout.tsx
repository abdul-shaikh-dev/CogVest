import { Ionicons } from "@expo/vector-icons";
import {
  Stack,
  usePathname,
  router,
  useNavigationContainerRef,
  useRootNavigationState,
  useRouter,
  type Href,
} from "expo-router";
import { NavigationContainerRefContext } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { Fragment, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useAutoBackupScheduler } from "@/src/features/backup/useAutoBackupScheduler";
import { useMonthEndSnapshotAutomation } from "@/src/features/progress";
import { AppButton, AppText, PremiumCard, ScreenContainer } from "@/src/components/common";
import { AppErrorBoundary } from "@/src/features/errorLog";
import { SharedFileReceiver } from "@/src/features/importFile";
import { RecoveryScreen } from "@/src/features/recovery";
import { AppLockGate } from "@/src/features/security";
import { useWidgetPrivacySync } from "@/src/features/widget/useWidgetSync";
import { useScreenCaptureProtection } from "@/src/hooks/useScreenCaptureProtection";
import { getPortfolioStore } from "@/src/store";
import { exportRecoveryCopies } from "@/src/services/backup";
import { getAutoBackupStore } from "@/src/services/backup/autoBackupRuntime";
import { getAppLockStore } from "@/src/services/security/appLock";
import { installErrorCapture, setErrorLogScreen } from "@/src/services/errorLog";
import { deleteStaleCasCacheFiles } from "@/src/services/import-export/casPdfExtraction";
import { takeStartupLinkPath } from "@/src/services/linking";
import { navigationOwnership, sessionMemory } from "@/src/services/session";
import { isVisualQaSessionActive } from "@/src/testing/visualQaSeed";
import { spacing, useTheme, createThemedStyles, ThemeProvider } from "@/src/theme";
import { useModalAnimation } from "@/src/hooks";

function MonthEndSnapshotAutomation({ enabled }: { enabled: boolean }) {
  useMonthEndSnapshotAutomation({ enabled });

  return null;
}

// Automatic encrypted backups (#899): at launch, on leaving the app, and
// after record changes. Off in visual QA, whose seeded data is not the user's.
function AutoBackupAutomation({ enabled }: { enabled: boolean }) {
  useAutoBackupScheduler({ enabled, getAutoBackupStore, portfolioStore: getPortfolioStore() });

  return null;
}

// Opens a link that reached the app before the navigator could handle it.
// It waits until the launch route ("/") has redirected to the Dashboard, so
// that redirect cannot replace the linked screen.
function StartupLinkReplay() {
  const rootKey = useRootNavigationState()?.key;
  const pathname = usePathname();
  const launchSettled = Boolean(rootKey) && pathname !== "/";

  useEffect(() => {
    if (!launchSettled) return;
    const path = takeStartupLinkPath();
    if (path) router.navigate(path as Href);
  }, [launchSettled]);

  return null;
}

// Android relaunches the activity for a system font-size change (#529) and
// briefly runs the old and new app trees side by side. This keeps expo-router's
// global navigation ref and router bound to the newest tree after the old one
// unmounts, so in-app links keep working. It sits outside the restore-keyed
// tree, which a backup restore remounts on purpose.
function FontRelaunchNavigationGuard() {
  const navigation = useNavigationContainerRef();
  const container = useContext(NavigationContainerRefContext);
  const boundRouter = useRouter();

  useEffect(() => {
    const globals = { ref: navigation, router };
    const id = navigationOwnership.claim(globals, { container, router: boundRouter });
    return () => navigationOwnership.release(id, globals);
  }, [boundRouter, container, navigation]);

  // Back that leaves the app is a deliberate exit: reopening starts fresh,
  // without unsaved input kept for a font-size relaunch.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!navigation.canGoBack()) sessionMemory.forgetAll();
      return false;
    });
    return () => subscription.remove();
  }, [navigation]);

  return null;
}

const FONT_LOAD_ATTEMPTS = 3;
const FONT_LOAD_TIMEOUT_MS = 10000;

async function loadFontWithTimeout(timeoutMs: number) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      Ionicons.loadFont(),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("Required interface assets timed out.")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

export async function loadRequiredFonts({
  timeoutMs = FONT_LOAD_TIMEOUT_MS,
}: { timeoutMs?: number } = {}) {
  let lastError: unknown;

  for (let attempt = 0; attempt < FONT_LOAD_ATTEMPTS; attempt += 1) {
    try {
      await loadFontWithTimeout(timeoutMs);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Required interface assets could not be loaded.");
}

export default function RootLayout() {
  const store = getPortfolioStore();
  const appearance = useSyncExternalStore(store.subscribe,
    () => store.getState().preferences.appearance ?? "dark",
    () => store.getState().preferences.appearance ?? "dark");
  return <ThemeProvider preference={appearance}><RootContents /></ThemeProvider>;
}

function RootContents() {
  const modalAnimation = useModalAnimation();
  const { colors, scheme } = useTheme();
  const styles = useStyles();
  const store = getPortfolioStore();
  const restoreEpoch = useSyncExternalStore(store.subscribe,
    () => store.getState().restoreEpoch, () => store.getState().restoreEpoch);
  const previousRestoreEpoch = useRef(restoreEpoch);
  const [showRestoreComplete, setShowRestoreComplete] = useState(false);
  useEffect(() => {
    if (previousRestoreEpoch.current === restoreEpoch) return;
    previousRestoreEpoch.current = restoreEpoch;
    // Keep completion outside the keyed navigation tree: restoring unmounts it.
    setShowRestoreComplete(true);
    if (router.canDismiss()) router.dismissAll();
    router.replace("/");
  }, [restoreEpoch]);
  const pathname = usePathname();
  // Unexpected errors are saved to the on-phone log (#903), with the screen they happened on.
  useEffect(() => {
    installErrorCapture();
  }, []);
  useEffect(() => {
    setErrorLogScreen(pathname);
  }, [pathname]);
  const [fontLoadAttempt, setFontLoadAttempt] = useState(0);
  const [fontState, setFontState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const recovery = useSyncExternalStore(
    store.subscribe,
    () => store.getState().storageRecovery,
    () => store.getState().storageRecovery,
  );
  const blockScreenCapture = useSyncExternalStore(
    store.subscribe,
    () => store.getState().preferences.blockScreenCapture === true,
    () => store.getState().preferences.blockScreenCapture === true,
  );
  const appLockStore = getAppLockStore();
  const appLockEnabled = useSyncExternalStore(appLockStore.subscribe,
    () => appLockStore.getState().settings.enabled, () => appLockStore.getState().settings.enabled);
  // While App lock is on, the recent-apps preview must not show values (#761).
  useScreenCaptureProtection(blockScreenCapture || appLockEnabled);
  const maskWealthValues = useSyncExternalStore(
    store.subscribe,
    () => store.getState().preferences.maskWealthValues,
    () => store.getState().preferences.maskWealthValues,
  );
  const showWidgetValue = useSyncExternalStore(
    store.subscribe,
    () => store.getState().preferences.showWidgetValue === true,
    () => store.getState().preferences.showWidgetValue === true,
  );
  // The home-screen widget hides its value whenever the app would (#786).
  useWidgetPrivacySync({ appLockEnabled, maskWealthValues, showWidgetValue });

  // A statement copy left by an interrupted CAS import must not stay in the cache (#659).
  useEffect(() => {
    deleteStaleCasCacheFiles();
  }, []);

  useEffect(() => {
    let active = true;

    loadRequiredFonts().then(
      () => {
        if (active) setFontState("ready");
      },
      () => {
        if (active) setFontState("error");
      },
    );

    return () => {
      active = false;
    };
  }, [fontLoadAttempt]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <AppLockGate appLockStore={appLockStore} />
        <Modal visible={showRestoreComplete} onRequestClose={() => setShowRestoreComplete(false)} animationType={modalAnimation}>
          <ScreenContainer scroll>
            <PremiumCard style={styles.restoreComplete}>
              <AppText accessibilityLiveRegion="polite" variant="title" weight="bold">Portfolio restored</AppText>
              <AppText color="secondary">Your backup has replaced the portfolio on this device.</AppText>
              <AppButton onPress={() => setShowRestoreComplete(false)} testID="backup-restore-done" title="Open Dashboard" />
            </PremiumCard>
          </ScreenContainer>
        </Modal>
        {recovery ? (
          <RecoveryScreen
            affectedAreas={recovery.incidents.map(
              (incident) => incident.displayName,
            )}
            hasRecoveryCopies={store.getState().readRecoveryCopies().length > 0}
            onExport={exportRecoveryCopies}
            onReset={() => store.getState().resetAffectedStorage()}
            recoveryCopiesPreserved={recovery.incidents.every(
              (incident) => incident.preserved,
            )}
          />
        ) : fontState !== "ready" ? (
          <View style={styles.assetGate} testID="app-asset-gate">
            {fontState === "loading" ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <>
                <Text style={styles.assetGateTitle}>
                  CogVest could not finish loading
                </Text>
                <Text style={styles.assetGateBody}>
                  Try again. If this continues, close and reopen CogVest.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setFontState("loading");
                    setFontLoadAttempt((attempt) => attempt + 1);
                  }}
                  style={styles.assetGateButton}
                  testID="retry-app-assets"
                >
                  <Text style={styles.assetGateButtonText}>Try again</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : (
          <>
          <FontRelaunchNavigationGuard />
          <AppErrorBoundary autoBackupStore={getAutoBackupStore}>
          <Fragment key={restoreEpoch}>
            <StartupLinkReplay />
            <SharedFileReceiver />
            <MonthEndSnapshotAutomation
              enabled={
                pathname !== "/visual-qa-seed" &&
                !isVisualQaSessionActive()
              }
            />
            <AutoBackupAutomation
              enabled={
                pathname !== "/visual-qa-seed" &&
                !isVisualQaSessionActive()
              }
            />
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: colors.background },
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text.primary,
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false, animation: "none" }} />
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="add-holding" options={{ headerShown: false }} />
              <Stack.Screen name="record-purchase" options={{ headerShown: false }} />
              <Stack.Screen
                name="quick-portfolio-setup"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="import-holdings"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="import-transactions"
                options={{ headerShown: false }}
              />
              <Stack.Screen name="ppf-account" options={{ headerShown: false }} />
              <Stack.Screen name="ppf-entry" options={{ headerShown: false }} />
              <Stack.Screen name="epf-account" options={{ headerShown: false }} />
              <Stack.Screen name="fixed-deposit" options={{ headerShown: false }} />
              <Stack.Screen name="epf-update" options={{ headerShown: false }} />
              <Stack.Screen name="epf-entry" options={{ headerShown: false }} />
              <Stack.Screen name="epf-import" options={{ headerShown: false }} />
              <Stack.Screen name="payouts" options={{ headerShown: false }} />
              <Stack.Screen name="payout-entry" options={{ headerShown: false }} />
              <Stack.Screen name="payout-coverage" options={{ headerShown: false }} />
              <Stack.Screen name="measurement-basis" options={{ headerShown: false }} />
              <Stack.Screen name="goal" options={{ headerShown: false }} />
              <Stack.Screen name="allocation-targets" options={{ headerShown: false }} />
              <Stack.Screen name="sips" options={{ headerShown: false }} />
              <Stack.Screen name="sip" options={{ headerShown: false }} />
              <Stack.Screen name="sip-due" options={{ headerShown: false }} />
              <Stack.Screen name="sip-confirm" options={{ headerShown: false }} />
              <Stack.Screen name="import-ppf" options={{ headerShown: false }} />
              <Stack.Screen name="import-file" options={{ headerShown: false }} />
              <Stack.Screen name="cash-entry" options={{ headerShown: false }} />
              <Stack.Screen name="investing-cash-qa" options={{ headerShown: false }} />
              <Stack.Screen name="xirr-qa" options={{ headerShown: false }} />
              <Stack.Screen name="capital-gains-qa" options={{ headerShown: false }} />
              <Stack.Screen name="depository-check" options={{ headerShown: false }} />
              <Stack.Screen name="depository-check-qa" options={{ headerShown: false }} />
              <Stack.Screen
                name="opening-position"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="holding-transactions"
                options={{ headerShown: false }}
              />
              <Stack.Screen name="trade" options={{ headerShown: false }} />
              <Stack.Screen name="insight" options={{ headerShown: false }} />
              <Stack.Screen name="holding-duration" options={{ headerShown: false }} />
              <Stack.Screen name="capital-gains" options={{ headerShown: false }} />
              <Stack.Screen name="sector-suggestions" options={{ headerShown: false }} />
              <Stack.Screen name="manage-assets" options={{ headerShown: false }} />
              <Stack.Screen name="asset" options={{ headerShown: false }} />
              <Stack.Screen name="sell-redeem" options={{ headerShown: false }} />
              <Stack.Screen name="settings" options={{ headerShown: false }} />
              <Stack.Screen name="futures" options={{ headerShown: false }} />
              <Stack.Screen name="backup" options={{ headerShown: false }} />
              <Stack.Screen name="auto-backup" options={{ headerShown: false }} />
              <Stack.Screen name="family-summary" options={{ headerShown: false }} />
              <Stack.Screen name="error-log" options={{ headerShown: false }} />
              <Stack.Screen name="error-qa" options={{ headerShown: false }} />
              <Stack.Screen name="quote-provider-qa" options={{ headerShown: false }} />
              <Stack.Screen
                name="review-snapshot"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="visual-qa-seed"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="e2e-evidence"
                options={{ headerShown: false }}
              />
            </Stack>
          </Fragment>
          </AppErrorBoundary>
          </>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  restoreComplete: {
    gap: spacing.lg,
    marginTop: spacing.xl,
  },
  assetGate: {
    alignItems: "center",
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: "center",
    padding: 32,
  },
  assetGateBody: {
    color: colors.text.secondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 320,
    textAlign: "center",
  },
  assetGateButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: 12,
    marginTop: 24,
    minHeight: 48,
    minWidth: 128,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  assetGateButtonText: {
    color: colors.text.inverse,
    fontSize: 15,
    fontWeight: "600",
  },
  assetGateTitle: {
    color: colors.text.primary,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  root: {
    backgroundColor: colors.background,
    flex: 1,
  },
}));
