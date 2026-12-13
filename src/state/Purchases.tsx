import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from "react";
import { AppState, Platform } from "react-native";
import { addLabels, remaining, type Counter } from "../core/counter";
import { isEntitled, purchaseState, type BuyOutcome, type Entitlement, type PurchaseState } from "../core/entitlement";
import { createPrintTracker } from "../core/printJobs";
import { cachedEntitlement, startIap } from "../services/iap";
import { keychain } from "../services/keychain";
import { printJobState } from "../services/printJob";
import { loadCounterFast, loadCounterPlain, saveCounter } from "../services/purchaseStore";
import { mergeCounters } from "../core/counter";

interface Api {
  counter: Counter;
  entitlement: Entitlement;
  /** True while a subscription is active. The free count no longer applies. */
  unlimited: boolean;
  /** Labels left before the paywall. Infinity while unlimited. */
  left: number;
  /** Counts labels that were printed, and keeps the count on the phone. */
  countLabels: (n: number) => void;
  /** Android: follows a print job and counts its labels only if it completes. */
  followPrint: (jobId: string, n: number, perPage: number[]) => void;
  /** Labels in Android print jobs still waiting. Not counted. Always zero on an iPhone. */
  held: number;
  /** True once both copies of the free count are read. */
  countsReady: boolean;
  /** The last purchase the store refused, other than a cancel. Null when nothing failed. */
  purchaseError: BuyOutcome | null;
  clearPurchaseError: () => void;
  setEntitlement: (e: Entitlement) => void;
}

const Ctx = createContext<Api | null>(null);

/** The free label count and the paid state. Browsing and queue building never read either one. */
export function PurchasesProvider({ children }: { children: React.ReactNode }) {
  const [counter, setCounter] = useState<Counter>(() => loadCounterFast(keychain));
  const startPurchase = (): PurchaseState => ({ error: null, entitlement: cachedEntitlement() });
  const [{ error: purchaseError, entitlement }, dispatchPurchase] = useReducer(purchaseState, undefined, startPurchase);
  const setEntitlement = useCallback((e: Entitlement) => dispatchPurchase({ type: "answer", entitlement: e }), []);
  const clearPurchaseError = useCallback(() => dispatchPurchase({ type: "attempt" }), []);

  // A failure the store reports through its listener is kept here, so the paywall can say what happened.
  // A cancel never arrives. Only a new attempt or an active plan clears it: the error path asks the store
  // again by itself, so a clear answer must not erase the message before the grower has read it.
  useEffect(
    () =>
      startIap(
        (e) => dispatchPurchase({ type: "answer", entitlement: e }),
        (outcome: BuyOutcome) => dispatchPurchase({ type: "refused", outcome })
      ),
    []
  );

  const [countRead, setCountRead] = useState(false);

  // The Keychain copy is read at once. The plain copy arrives a moment later and the larger count wins.
  useEffect(() => {
    let live = true;
    loadCounterPlain(AsyncStorage)
      .then((plain) => live && setCounter((c) => mergeCounters(c, plain)))
      .finally(() => live && setCountRead(true));
    return () => {
      live = false;
    };
  }, []);

  const countLabels = useCallback((n: number) => {
    setCounter((c) => {
      const next = addLabels(c, n);
      void saveCounter(keychain, AsyncStorage, next);
      return next;
    });
  }, []);

  const [held, setHeld] = useState(0);
  const [pendingJobs, setPendingJobs] = useState(0);
  const [tracker] = useState(() =>
    createPrintTracker({ store: AsyncStorage, stateOf: printJobState, onCompleted: countLabels, onHeld: setHeld, onPending: setPendingJobs })
  );
  const followPrint = useCallback((jobId: string, n: number, perPage: number[]) => void tracker.follow(jobId, n, perPage), [tracker]);

  // Android only. Waiting print jobs are asked about every two seconds, and only while one is waiting,
  // and again when the app comes back to the front. Not before both copies of the count are read, so a job that finished
  // cannot be added to the smaller one.
  useEffect(() => {
    if (Platform.OS !== "android" || !countRead) return;
    void tracker.check();
    const timer = pendingJobs > 0 ? setInterval(() => void tracker.check(), 2000) : null;
    const awake = AppState.addEventListener("change", (s) => {
      if (s === "active") void tracker.check();
    });
    return () => {
      if (timer) clearInterval(timer);
      awake.remove();
    };
  }, [tracker, countRead, pendingJobs]);

  const unlimited = isEntitled(entitlement, Date.now());
  const api = useMemo<Api>(
    () => ({ counter, entitlement, unlimited, left: remaining(counter, unlimited), countLabels, followPrint, held, countsReady: countRead, purchaseError, clearPurchaseError, setEntitlement }),
    [counter, entitlement, unlimited, countLabels, followPrint, held, countRead, purchaseError, clearPurchaseError, setEntitlement]
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePurchases(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error("PurchasesProvider is missing");
  return v;
}
