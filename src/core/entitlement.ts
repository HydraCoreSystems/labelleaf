/**
 * What the grower has paid for. Plain logic with no native code, tested without a phone.
 *
 * LabelLeaf Unlimited is one subscription group with two plans. Both product ids are defined here and
 * nowhere else. An active plan lifts the free label count. Nothing else changes with payment: every
 * feature works in the free app.
 *
 * Prices live in the store, Apple's or Google Play's, and the paywall shows the store's own answer, never
 * a number typed here. Google Play uses the same two product ids as App Store Connect.
 */

/** App Store Connect app id 6832112416, subscription group "LabelLeaf Unlimited". */
export const PLAN_MONTHLY = "com.gatheringmoss.labelleaf.monthly";
export const PLAN_ANNUAL = "com.gatheringmoss.labelleaf.annual";

/** In the order the paywall shows them. */
export const SUBSCRIPTION_SKUS = [PLAN_ANNUAL, PLAN_MONTHLY] as const;

/** What the app remembers, so a paid grower is not locked out when the phone has no signal. */
export interface Entitlement {
  /** When the current paid period ends, in milliseconds. Null when there is no subscription. */
  until: number | null;
  /**
   * True when the store said a plan is active but gave no end date, which is what Google Play does.
   * It stays true, offline or not, until the store gives a clear answer that nothing is active.
   */
  open?: boolean;
}

export const NO_ENTITLEMENT: Entitlement = { until: null };

/** Active while a paid period has not ended, or while the store's last clear answer was active with no date. */
export function isEntitled(e: Entitlement | null | undefined, now: number): boolean {
  if (!e) return false;
  if (e.open === true) return true;
  return typeof e.until === "number" && Number.isFinite(e.until) && e.until > now;
}

/** Reads a saved entitlement. Anything damaged reads as none. */
export function readEntitlement(raw: unknown): Entitlement {
  const r = (raw ?? {}) as { until?: unknown; open?: unknown };
  const until = typeof r.until === "number" && Number.isFinite(r.until) ? r.until : null;
  return r.open === true ? { until, open: true } : { until };
}

/** The slice of the store's answer this app reads. */
export interface ActiveSub {
  productId: string;
  isActive: boolean;
  expirationDateIOS?: number | null;
}

const DAY = 86_400_000;

/**
 * Works out the entitlement from the store's active subscriptions. Other products are ignored.
 *
 * A clear answer is a list from the store. An active plan on Android has no date, so it stays active
 * until a later clear answer says nothing is. Failing to reach the store is not an answer and never
 * reaches this function. On an iPhone a plan with no date still counts for a day.
 */
export function entitlementFrom(subs: ActiveSub[], now: number, platform = "ios"): Entitlement {
  let until = 0;
  let open = false;
  for (const s of subs) {
    if (!s.isActive || !(SUBSCRIPTION_SKUS as readonly string[]).includes(s.productId)) continue;
    if (typeof s.expirationDateIOS === "number" && s.expirationDateIOS > 0) until = Math.max(until, s.expirationDateIOS);
    else if (platform === "android") open = true;
    else until = Math.max(until, now + DAY);
  }
  const dated = until > now ? until : null;
  return open ? { until: dated, open: true } : { until: dated };
}

/** The slice of a store product the paywall reads. */
export interface PlanProduct {
  id: string;
  displayPrice: string;
}

/** Plans in the order the paywall shows them. Anything else the store sends is dropped. */
export function orderPlans<T extends { id: string }>(products: T[]): T[] {
  return (SUBSCRIPTION_SKUS as readonly string[])
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is T => !!p);
}

/** Whether this build can sell at all: on an iPhone through Apple, on Android through Google Play. */
export const canSell = (platform: string): boolean => platform === "ios" || platform === "android";

/** The slice of a Google Play subscription offer this app reads. */
export interface PlayOffer {
  offerTokenAndroid?: string | null;
  pricingPhasesAndroid?: {
    pricingPhaseList: { formattedPrice: string; priceAmountMicros: string }[];
  } | null;
}

export interface PlayPlanPrice {
  offerToken: string;
  displayPrice: string;
}

/**
 * The plain paid offer of a Play subscription. Play needs an offer token on every subscription purchase.
 * LabelLeaf has no free trial, so any offer with a free phase is never chosen. The offer with a single
 * pricing phase (the base plan) is preferred. The price shown is the one that offer charges and keeps
 * charging. Null when Play sent no usable offer.
 */
export function playBaseOffer(offers: PlayOffer[] | null | undefined): PlayPlanPrice | null {
  const paid = (offers ?? []).filter((o) => {
    const phases = o.pricingPhasesAndroid?.pricingPhaseList ?? [];
    return !!o.offerTokenAndroid && phases.length > 0 && phases.every((p) => Number(p.priceAmountMicros) > 0);
  });
  const pick = paid.find((o) => o.pricingPhasesAndroid!.pricingPhaseList.length === 1) ?? paid[0];
  if (!pick) return null;
  const phases = pick.pricingPhasesAndroid!.pricingPhaseList;
  return { offerToken: pick.offerTokenAndroid!, displayPrice: phases[phases.length - 1].formattedPrice };
}

/** The slice of a Play purchase needed to decide whether it still has to be acknowledged. */
export interface PlayPurchase {
  productId: string;
  purchaseState?: string | null;
  isAcknowledgedAndroid?: boolean | null;
}

/**
 * Paid Play subscriptions nobody has acknowledged yet. Google refunds one that stays that way for three
 * days. A pending payment is left alone until it clears.
 */
export function needsAcknowledgement<T extends PlayPurchase>(purchases: T[]): T[] {
  return purchases.filter(
    (p) =>
      (SUBSCRIPTION_SKUS as readonly string[]).includes(p.productId) &&
      p.purchaseState === "purchased" &&
      p.isAcknowledgedAndroid === false
  );
}

export type BuyOutcome = "cancelled" | "noPlan" | "store";

/**
 * Sorts a failed purchase into what the grower should be told. A cancel is the grower's own choice and gets
 * no store failure card. A plan Play did not offer is said as such. Anything else is a store problem.
 */
export function classifyBuyError(err: unknown): BuyOutcome {
  const e = (err ?? {}) as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" ? e.code.toLowerCase() : "";
  const message = typeof e.message === "string" ? e.message.toLowerCase() : "";
  if (/cancel/.test(code) || /user[-_ ]?cancel|cancell?ed by (the )?user|user canceled/.test(message)) return "cancelled";
  if (message.includes("sent no offer")) return "noPlan";
  return "store";
}

/**
 * What the purchase layer holds: the paid state, and the last purchase the store refused.
 *
 * The refusal is kept until a new attempt or an active plan clears it. A clear answer from the store never
 * clears it, and that is the rule this type exists for: the error path asks the store again by itself, and
 * that answer must not erase a message the grower has not read yet. A cancel never sets anything.
 */
export interface PurchaseState {
  error: BuyOutcome | null;
  entitlement: Entitlement;
}

export type PurchaseEvent =
  | { type: "refused"; outcome: BuyOutcome }
  | { type: "attempt" }
  | { type: "answer"; entitlement: Entitlement };

export const NO_PURCHASE: PurchaseState = { error: null, entitlement: NO_ENTITLEMENT };

/** The one rule for the paid state and the purchase message. The provider holds nothing else. */
export function purchaseState(state: PurchaseState, event: PurchaseEvent): PurchaseState {
  if (event.type === "refused") return event.outcome === "cancelled" ? state : { ...state, error: event.outcome };
  if (event.type === "attempt") return { ...state, error: null };
  // A clear answer moves the entitlement and nothing else, except an active plan, which ends the failure.
  return { ...state, entitlement: event.entitlement, error: isEntitled(event.entitlement, Date.now()) ? null : state.error };
}

/** The expected plans the store did not return. */
export function missingPlans(plans: { id: string }[]): string[] {
  return SUBSCRIPTION_SKUS.filter((sku) => !plans.some((p) => p.id === sku));
}
