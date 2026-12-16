import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { PrintResult } from "../core/printJobs";
import { pdfDataUri } from "../pdf/base64";
import { CSV_BOM } from "../queue/queue";
import { printIosPdf, startPrintJob } from "./printJob";

export interface PrintPdfOptions {
  /** Labels on each page, so an Android page range chosen in the print window can be counted. */
  perPage?: number[];
  /**
   * True only for a label run that the free count will record. It is required, so no caller can
   * print labels without saying whether the count owns them. On an iPhone a counted free run hides
   * the dialog copies control and page range control, because the dialog hands back no copies value
   * and the run that passed the gate must be the run that prints, once and whole. A paid run and the
   * calibration test sheet pass false and keep the system controls. Android needs no hiding: its job
   * report names the copies and pages chosen, and the count records what really printed.
   */
  countedFree: boolean;
}

/**
 * Opens the system print dialog with the exact size PDF.
 *
 * On an iPhone this goes through LabelLeaf's own print module and returns when the print has gone
 * through, and throws if it was cancelled, failed, or the module is missing. There is no fallback
 * dialog, restricted or not. Android's dialog gives no such answer, so there it goes through the
 * same module's Android side and returns the job to follow. Nothing is known to have printed yet.
 *
 * Android prints from a file in the cache that belongs to this job alone, so a second print can never
 * replace the file of a job still waiting. The print module removes it when the job is finished and
 * clears out old ones.
 */
export async function printPdf(bytes: Uint8Array, options: PrintPdfOptions): Promise<PrintResult> {
  if (Platform.OS === "android") {
    const file = new File(Paths.cache, `labelleaf-labels-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`);
    file.create({ overwrite: true });
    await file.write(bytes);
    return { kind: "job", jobId: await startPrintJob(file.uri, "LabelLeaf labels"), perPage: options.perPage ?? [] };
  }
  if (Platform.OS === "ios") {
    await printIosPdf(pdfDataUri(bytes), options.countedFree);
    return { kind: "done" };
  }
  throw new Error("Printing is not available on this platform");
}

/** Saves the queue as a CSV file and opens the share sheet. */
export async function shareCsv(csv: string, dialogTitle: string): Promise<void> {
  const file = new File(Paths.cache, "labelleaf-labels.csv");
  file.create({ overwrite: true });
  await file.write(CSV_BOM + csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: "text/csv",
    UTI: "public.comma-separated-values-text",
    dialogTitle,
  });
}
