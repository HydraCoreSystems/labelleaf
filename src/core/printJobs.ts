/**
 * Follows Android print jobs until the print system says what became of them. Plain logic with no
 * native code, tested without a phone.
 *
 * THE RULE. Labels are counted for a job that reports completed, and for nothing else. A cancelled job
 * counts nothing. A job that can no longer be found counts nothing.
 *
 * WHAT IS COUNTED. The job's own report decides: the copies the grower chose in the print window, and
 * the page range they chose. A run of 30 labels printed twice counts 60. Pages 2 to 3 only count the
 * labels on pages 2 and 3. When the report has no copies or pages, the whole run counts once.
 *
 * HOLDING. While a job is waiting, its labels are held against the free count so a printer that is
 * switched off cannot be used to queue more free labels than there are. A failed job holds its labels
 * for a day, because it can be restarted from the print notification and would then print.
 *
 * LEAKS WE ACCEPT, because Android does not give the truth to close them:
 * 1. The app process dies while a job is waiting and the job completes. Android forgets finished jobs of
 *    a dead process, so the job reads as unknown and counts nothing.
 * 2. A failed job restarted and completed after a day, or any job still unfinished after a week, is no
 *    longer followed and counts nothing.
 * 3. Printing a sheet that comes out badly cannot be known. The count follows the job, not the ink.
 * Closing any of these by counting a cancel is never done.
 */
import type { KeyValueStore } from "../storage/storage";

export type PrintJobState = "created" | "queued" | "started" | "blocked" | "completed" | "failed" | "cancelled" | "unknown";

/** What the print system says about one job. Pages are flat start and end pairs, 0 based, end included. */
export interface PrintJobReport {
  state: PrintJobState;
  copies?: number;
  pages?: number[] | null;
}

/** What a print call hands back: finished already (iPhone), or a job still to be followed (Android). */
export type PrintResult = { kind: "done" } | { kind: "job"; jobId: string; perPage: number[] };

export interface PendingPrint {
  id: string;
  /** Labels in the whole run, printed once. */
  labels: number;
  /** Labels on each page of the run, in page order. */
  perPage?: number[];
  /** When the job was started, in milliseconds. */
  since?: number;
  /** True after the job reported failed. */
  failed?: boolean;
}

export const PENDING_KEY = "labelleaf.printjobs.v1";
export const FAILED_HOLD_MS = 24 * 3_600_000;
export const FOLLOW_MS = 7 * 24 * 3_600_000;

/** Counts a finished print at once, or starts following a job that has not finished. */
export function recordPrint(
  result: PrintResult,
  labels: number,
  to: { count: (n: number) => void; follow: (jobId: string, n: number, perPage: number[]) => void }
): void {
  if (result.kind === "done") to.count(labels);
  else to.follow(result.jobId, labels, result.perPage);
}

/**
 * The labels a completed job printed: its pages in range, times its copies.
 *
 * A page is counted once, whatever the report says. The print system can name the same page twice, or
 * send overlapping or unsorted ranges, and each page of the run carries its own labels. Counting a page
 * twice would charge the grower for a label that was printed once, so the ranges are folded into a set
 * of pages before the labels are added up.
 */
export function labelsPrinted(job: PendingPrint, report: PrintJobReport): number {
  const copies = Number.isFinite(report.copies) && (report.copies as number) >= 1 ? Math.floor(report.copies as number) : 1;
  const per = job.perPage;
  const pages = report.pages;
  if (!per || !pages || pages.length < 2) return job.labels * copies;
  const counted = new Set<number>();
  for (let i = 0; i + 1 < pages.length; i += 2) {
    const from = Math.max(0, Math.ceil(pages[i]));
    const to = Math.min(per.length - 1, Math.floor(pages[i + 1]));
    for (let p = from; p <= to; p++) counted.add(p);
  }
  let sum = 0;
  for (const p of counted) sum += per[p];
  return sum * copies;
}

function readPending(text: string | null): PendingPrint[] {
  try {
    const raw: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p) => !!p && typeof p.id === "string" && typeof p.labels === "number" && Number.isFinite(p.labels) && p.labels > 0)
      .map((p) => ({
        id: p.id as string,
        labels: p.labels as number,
        perPage: Array.isArray(p.perPage) && p.perPage.every((n: unknown) => typeof n === "number" && n >= 0) ? (p.perPage as number[]) : undefined,
        since: typeof p.since === "number" ? p.since : undefined,
        failed: p.failed === true ? true : undefined,
      }));
  } catch {
    return [];
  }
}

export interface PrintTracker {
  follow: (jobId: string, labels: number, perPage?: number[]) => Promise<void>;
  /** Asks about every waiting job once. */
  check: () => Promise<void>;
}

export function createPrintTracker(deps: {
  store: KeyValueStore;
  stateOf: (jobId: string) => Promise<PrintJobReport>;
  /** Called once for each job that completed, with the labels it printed. */
  onCompleted: (labels: number) => void;
  /** Called with the number of labels held by waiting jobs. */
  onHeld: (labels: number) => void;
  /** Called after each check with how many jobs are still followed. */
  onPending?: (jobs: number) => void;
  now?: () => number;
}): PrintTracker {
  const now = deps.now ?? Date.now;
  let pending: PendingPrint[] | null = null;
  let chain: Promise<void> = Promise.resolve();

  const load = async (): Promise<PendingPrint[]> => {
    if (!pending) {
      try {
        pending = readPending(await deps.store.getItem(PENDING_KEY));
      } catch {
        pending = [];
      }
      deps.onPending?.(pending.length);
    }
    return pending;
  };

  const holds = (p: PendingPrint, t: number) => !p.failed || t - (p.since ?? t) < FAILED_HOLD_MS;

  const keep = async (next: PendingPrint[]) => {
    pending = next;
    const t = now();
    deps.onHeld(next.reduce((sum, p) => sum + (holds(p, t) ? p.labels : 0), 0));
    deps.onPending?.(next.length);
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
    const t = now();
    let completed = 0;
    const waiting: PendingPrint[] = [];
    for (const job of jobs) {
      if (t - (job.since ?? t) >= FOLLOW_MS) continue; // no longer followed, never counted
      let report: PrintJobReport;
      try {
        report = await deps.stateOf(job.id);
      } catch {
        waiting.push(job); // no answer this time, ask again
        continue;
      }
      if (report.state === "completed") completed += labelsPrinted(job, report);
      else if (report.state !== "cancelled" && report.state !== "unknown") {
        waiting.push({ ...job, since: job.since ?? t, failed: report.state === "failed" ? true : undefined });
      }
    }
    // Taken off the list before counting, so a job is counted once at most.
    await keep(waiting);
    if (completed > 0) deps.onCompleted(completed);
  };

  return {
    follow: (id, labels, perPage) =>
      inTurn(async () => {
        await keep([...(await load()), { id, labels, perPage, since: now() }]);
        await checkNow();
      }),
    check: () => inTurn(checkNow),
  };
}
