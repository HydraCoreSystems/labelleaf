/**
 * In app purchase through expo-iap: Apple on an iPhone, Google Play on Android. This is the only file
 * that touches it.
 *
 * It loads the library only on those two platforms. Where there is no store to answer (a development
 * build, a simulator, the web) nothing completes and nothing is granted: the paywall says the store
 * could not be reached and the count stays as it was.
 * An entitlement exists only because the store said so. It is never faked.
 */
import { AppState, Platform } from "react-native";
import {
  SUBSCRIPTION_SKUS,
  canSell,
  entitlementFrom,
  isEntitled,
  needsAcknowledgement,
  orderPlans,
  playBaseOffer,
  type ActiveSub,
  type Entitlement,
  type PlanProduct,
  type PlayOffer,
} from "../core/entitlement";
import { ANDROID_PACKAGE } from "../core/links";
import { keychain } from "./keychain";
import { loadEntitlement, saveEntitlement } from "./purchaseStore";

type Iap = typeof import("expo-iap");
let loaded: Iap | null = null;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const iap = (): Iap => (loaded ??= require("expo-iap") as Iap);

/** For tests only: hands in a stand in for the store library. The app itself never calls this. */
export function injectStoreLibrary(lib: unknown): void {
  // Metro folds NODE_ENV to "production" in a release build, so this body is dropped from the shipped bundle.
  if (process.env.NODE_ENV === "production") return;
  loaded = lib as Iap;
}

export const iapAvailable = (): boolean => canSell(Platform.OS);

/** What was last confirmed paid, so a paid grower stays unlocked with no signal. */
export const cachedEntitlement = (): Entitlement => loadEntitlement(keychain);

export const cachedUnlimited = (now = Date.now()): boolean => iapAvailable() && isEntitled(cachedEntitlement(), now);

const onPlay = (): boolean => Platform.OS === "android";

/**
 * Google Play only. Acknowledges a paid subscription the purchase listener never saw, for example when
 * the app was closed during payment. A failure here is tried again at the next check.
 */
async function acknowledgeMissed(): Promise<void> {
  try {
    const owned = await iap().getAvailablePurchases();
    for (const purchase of needsAcknowledgement(owned)) {
      await iap().finishTransaction({ purchase, isConsumable: false });
    }
  } catch {
    /* the next check tries again */
  }
}

/** Asks the store what is active. Throws when the store cannot be reached. */
async function ask(): Promise<Entitlement> {
  if (onPlay()) await acknowledgeMissed();
  const subs = (await iap().getActiveSubscriptions([...SUBSCRIPTION_SKUS])) as unknown as ActiveSub[];
  const e = entitlementFrom(subs, Date.now(), Platform.OS);
  saveEntitlement(keychain, e);
  return e;
}

/**
 * Opens the store connection, keeps the entitlement in step with it, and returns a function that closes
 * it. onChange gets each clear answer from the store, and nothing when the store cannot be reached.
 */
export function startIap(onChange: (e: Entitlement) => void): () => void {
  if (!iapAvailable()) return () => undefined;
  let live = true;
  const sync = () =>
    ask()
      .then((e) => live && onChange(e))
      .catch(() => undefined);

  const updated = iap().purchaseUpdatedListener((purchase) => {
    // A purchase only counts once it is finished. Finishing it is how the store knows it was delivered.
    iap()
      .finishTransaction({ purchase, isConsumable: false })
      .catch(() => undefined)
      .then(sync);
  });
  const failed = iap().purchaseErrorListener(() => undefined);
  const awake = AppState.addEventListener("change", (s) => {
    if (s === "active") sync();
  });
  iap()
    .initConnection()
    .then(sync)
    .catch(() => undefined);

  return () => {
    live = false;
    updated.remove();
    failed.remove();
    awake.remove();
    iap().endConnection().catch(() => undefined);
  };
}

type PlayProduct = PlanProduct & { subscriptionOffers?: PlayOffer[] | null };

async function fetchPlans(): Promise<PlayProduct[]> {
  const lib = iap();
  await lib.initConnection();
  return ((await lib.fetchProducts({ skus: [...SUBSCRIPTION_SKUS], type: "subs" })) ?? []) as unknown as PlayProduct[];
}

/** The plans with the store's own prices. Throws when the store cannot be reached. */
export async function loadPlans(): Promise<PlanProduct[]> {
  const subs = await fetchPlans();
  if (!onPlay()) return orderPlans<PlanProduct>(subs);
  // On Play the price shown has to be the price of the offer that buy() will send.
  const priced = subs.flatMap((p) => {
    const offer = playBaseOffer(p.subscriptionOffers);
    return offer ? [{ id: p.id, displayPrice: offer.displayPrice }] : [];
  });
  if (priced.length === 0) throw new Error("Google Play sent no plan that can be bought");
  return orderPlans(priced);
}

/** Starts a purchase. The answer arrives through the listener started by startIap. */
export async function buy(sku: string): Promise<void> {
  if (onPlay()) {
    // Asked fresh each time, because Play offer tokens can change.
    const offer = playBaseOffer((await fetchPlans()).find((p) => p.id === sku)?.subscriptionOffers);
    if (!offer) throw new Error("Google Play sent no offer for this plan");
    await iap().requestPurchase({
      request: { google: { skus: [sku], subscriptionOffers: [{ sku, offerToken: offer.offerToken }] } },
      type: "subs",
    });
    return;
  }
  await iap().requestPurchase({ request: { apple: { sku } }, type: "subs" });
}

/** Asks the store to bring back earlier purchases, then checks. Returns what is now active. */
export async function restore(): Promise<Entitlement> {
  await iap().restorePurchases();
  return ask();
}

/** Opens the store's page for managing or cancelling a subscription. */
export async function manage(): Promise<void> {
  await iap().deepLinkToSubscriptions(onPlay() ? { packageNameAndroid: ANDROID_PACKAGE } : {});
}
