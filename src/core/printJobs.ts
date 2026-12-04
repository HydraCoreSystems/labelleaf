/**
 * Follows Android print jobs until the print system says what became of them. Plain logic with no
 * native code, tested without a phone.
 *
 * THE RULE. Labels are counted for a job that reports completed, and for nothing else. A cancelled job
 * counts nothing. A job that can no longer be found counts nothing. A failed job counts nothing but is
 * still followed, because the grower can restart it from the print notification.
 *
 * While a job is waiting, its labels are held against the free count so a printer that is switched off
 * cannot be used to queue more free labels than there are. Holding is not counting: it ends the moment
 * the job is cancelled.
 */
import type { KeyValueStore } from "../storage/storage";

export type PrintJobState = "created" | "queued" | "started" | "blocked" | "completed" | "failed" | "cancelled" | "unknown";

/** What a print call hands back: finished already (iPhone), or a job still to be followed (Android). */
export type PrintResult = { kind: "done" } | { kind: "job"; jobId: string };

export interface PendingPrint {
  id: string;
  labels: number;
  /** True after the job reported failed. Its labels are not held while it stays failed. */
  failed?: boolean;
}

export const PENDING_KEY = "labelleaf.printjobs.v1";

/** Counts a finished print at once, or starts following a job that has not finished. */
export function recordPrint(
  result: PrintResult,
  labels: number,
  to: { count: (n: number) => void; follow: (jobId: string, n: number) => void }
): void {
  if (result.kind === "done") to.count(labels);
  else to.follow(result.jobId, labels);
}

function readPending(text: string | null): PendingPrint[] {
  try {
    const raw: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (p): p is PendingPrint => !!p && typeof p.id === "string" && typeof p.labels === "number" && Number.isFinite(p.labels) && p.labels > 0
    );
  } catch {
    return [];
  }
}

export interface PrintTracker {
  follow: (jobId: string, labels: number) => Promise<void>;
  /** Asks about every waiting job once. */
  check: () => Promise<void>;
}

export function createPrintTracker(deps: {
  store: KeyValueStore;
  stateOf: (jobId: string) => Promise<PrintJobState>;
  /** Called once for each job that completed. */
  onCompleted: (labels: number) => void;
  /** Called with the number of labels held by waiting jobs. */
  onHeld: (labels: number) => void;
}): PrintTracker {
  let pending: PendingPrint[] | null = null;
  let chain: Promise<void> = Promise.resolve();

  const load = async (): Promise<PendingPrint[]> => {
    if (!pending) {
      try {
        pending = readPending(await deps.store.getItem(PENDING_KEY));
      } catch {
        pending = [];
      }
    }
    return pending;
  };

  const keep = async (next: PendingPrint[]) => {
    pending = next;
    deps.onHeld(next.reduce((sum, p) => sum + (p.failed ? 0 : p.labels), 0));
    try {
      await deps.store.setItem(PENDING_KEY, JSON.stringify(next));
    } catch {
      /* the list in memory still follows the job while the app is open */
    }
  };

  // One thing at a time, so two checks can never count the same job twice.
  const inTurn = (work: () => Promise<void>) => (chain = chain.then(work).catch(() => undefined));

  const checkNow = async () => {
    const jobs = await load();
    if (jobs.length === 0) return;
    const waiting: PendingPrint[] = [];
    let completed = 0;
    for (const job of jobs) {
      let state: PrintJobState;
      try {
        state = await deps.stateOf(job.id);
      } catch {
        waiting.push(job); // no answer this time, ask again
        continue;
      }
      if (state === "completed") completed += job.labels;
      else if (state !== "cancelled" && state !== "unknown") waiting.push({ id: job.id, labels: job.labels, failed: state === "failed" });
    }
    // Taken off the list before counting, so a job is counted once at most.
    await keep(waiting);
    if (completed > 0) deps.onCompleted(completed);
  };

  return {
    follow: (id, labels) =>
      inTurn(async () => {
        await keep([...(await load()), { id, labels }]);
        await checkNow();
      }),
    check: () => inTurn(checkNow),
  };
}
