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
  classifyBuyError,
  entitlementFrom,
  isEntitled,
  needsAcknowledgement,
  orderPlans,
  playBaseOffer,
  type ActiveSub,
  type BuyOutcome,
  type Entitlement,
  type PlanProduct,
  type PlayOffer,
} from "../core/entitlement";
import { ANDROID_PACKAGE } from "../core/links";
import { keychain } from "./keychain";
import { loadEntitlement, saveEntitlement } from "./purchaseStore";
import { iapLibrary } from "./storeLibrary";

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
    const owned = await iapLibrary().getAvailablePurchases();
    for (const purchase of needsAcknowledgement(owned)) {
      await iapLibrary().finishTransaction({ purchase, isConsumable: false });
    }
  } catch {
    /* the next check tries again */
  }
}

/** Asks the store what is active. Throws when the store cannot be reached. */
async function ask(): Promise<Entitlement> {
  if (onPlay()) await acknowledgeMissed();
  const subs = (await iapLibrary().getActiveSubscriptions([...SUBSCRIPTION_SKUS])) as unknown as ActiveSub[];
  const e = entitlementFrom(subs, Date.now(), Platform.OS);
  saveEntitlement(keychain, e);
  return e;
}

/**
 * Opens the store connection, keeps the entitlement in step with it, and returns a function that closes
 * it. onChange gets each clear answer from the store, and nothing when the store cannot be reached.
 * onPurchaseError gets a purchase that failed for a reason other than the grower cancelling, so the
 * screen can say so. A cancel is the grower's own choice and is never reported as a failure.
 */
export function startIap(onChange: (e: Entitlement) => void, onPurchaseError?: (outcome: BuyOutcome) => void): () => void {
  if (!iapAvailable()) return () => undefined;
  let live = true;
  const sync = () =>
    ask()
      .then((e) => live && onChange(e))
      .catch(() => undefined);

  const updated = iapLibrary().purchaseUpdatedListener((purchase) => {
    // A purchase only counts once it is finished. Finishing it is how the store knows it was delivered.
    iapLibrary()
      .finishTransaction({ purchase, isConsumable: false })
      .catch(() => undefined)
      .then(sync);
  });
  const failed = iapLibrary().purchaseErrorListener((err) => {
    // The store answered with a failure instead of a purchase. Say so, then ask what is true now.
    const outcome = classifyBuyError(err);
    if (outcome === "cancelled") return;
    onPurchaseError?.(outcome);
    void sync();
  });
  const awake = AppState.addEventListener("change", (s) => {
    if (s === "active") sync();
  });
  iapLibrary()
    .initConnection()
    .then(sync)
    .catch(() => undefined);

  return () => {
    live = false;
    updated.remove();
    failed.remove();
    awake.remove();
    iapLibrary().endConnection().catch(() => undefined);
  };
}

type PlayProduct = PlanProduct & { subscriptionOffers?: PlayOffer[] | null };

async function fetchPlans(): Promise<PlayProduct[]> {
  const lib = iapLibrary();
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
    await iapLibrary().requestPurchase({
      request: { google: { skus: [sku], subscriptionOffers: [{ sku, offerToken: offer.offerToken }] } },
      type: "subs",
    });
    return;
  }
  await iapLibrary().requestPurchase({ request: { apple: { sku } }, type: "subs" });
}

/** Asks the store to bring back earlier purchases, then checks. Returns what is now active. */
export async function restore(): Promise<Entitlement> {
  await iapLibrary().restorePurchases();
  return ask();
}

/** Opens the store's page for managing or cancelling a subscription. */
export async function manage(): Promise<void> {
  await iapLibrary().deepLinkToSubscriptions(onPlay() ? { packageNameAndroid: ANDROID_PACKAGE } : {});
}
