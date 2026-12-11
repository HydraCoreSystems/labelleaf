type Iap = typeof import("expo-iap");

let loaded: Iap | null = null;

/** Lazily loads expo-iap once. Kept in its own module so tests can mock it without a runtime hook. */
export function iapLibrary(): Iap {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (loaded ??= require("expo-iap") as Iap);
}
