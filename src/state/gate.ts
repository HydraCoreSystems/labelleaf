import { COPY } from "../ui/copy";
import type { LoadStatus } from "../storage/storage";

/** The app draws nothing until fonts, the saved list and both copies of the free count are read. */
export const gateOpen = (a: { fontsReady: boolean; ready: boolean; countsReady: boolean }): boolean =>
  a.fontsReady && a.ready && a.countsReady;

/** What the grower is told about the saved list, or null when there is nothing to say. */
export function recoveryMessage(status: LoadStatus, dropped: number): string | null {
  if (status === "damaged") return COPY.recovery.damaged;
  if (status === "repaired") return COPY.recovery.repaired(dropped);
  if (status === "unreadable") return COPY.recovery.unreadable;
  return null;
}
