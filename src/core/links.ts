/**
 * The legal links shown on the paywall and in Settings. Kept out of the copy file because a web
 * address has hyphens in it, and the copy rules allow no hyphen in words people read.
 */
export const TERMS_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

/** Apple's license above does not cover Android buyers, who buy under Google Play's terms. */
export const PLAY_TERMS_URL = "https://play.google.com/about/play-terms/";

export const termsUrl = (platform: string): string => (platform === "android" ? PLAY_TERMS_URL : TERMS_URL);

/** Matches android.package in app.json. A test holds the two together. */
export const ANDROID_PACKAGE = "com.gatheringmoss.labelleaf";

/**
 * The privacy page, served from this repo's docs folder by GitHub Pages, the way the sibling apps do it.
 * It is live only once Pages is switched on for the repo. Changing the address is this one line.
 */
export const PRIVACY_URL = "https://gatheringmoss.shop/pages/labelleaf-privacy-policy";
