import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { PrintResult } from "../core/printJobs";
import { pdfDataUri } from "../pdf/base64";
import { CSV_BOM } from "../queue/queue";
import { startPrintJob } from "./printJob";

/**
 * Opens the system print dialog with the exact size PDF.
 *
 * On an iPhone this returns when the print has gone through, and throws if it was cancelled. Android's
 * dialog gives no such answer, so there it goes through LabelLeaf's own print job module and returns
 * the job to follow. Nothing is known to have printed yet.
 *
 * Android prints from a file in the cache that belongs to this job alone, so a second print can never
 * replace the file of a job still waiting. The print module removes it when the job is finished and
 * clears out old ones. perPage is how many labels sit on each page, so a page range chosen in the
 * print window can be counted.
 */
export async function printPdf(bytes: Uint8Array, perPage: number[] = []): Promise<PrintResult> {
  if (Platform.OS === "android") {
    const file = new File(Paths.cache, `labelleaf-labels-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`);
    file.create({ overwrite: true });
    await file.write(bytes);
    return { kind: "job", jobId: await startPrintJob(file.uri, "LabelLeaf labels"), perPage };
  }
  await Print.printAsync({ uri: pdfDataUri(bytes) });
  return { kind: "done" };
}

/** Saves a backup as a text file and opens the share sheet. */
export async function shareBackup(text: string, dialogTitle: string): Promise<void> {
  const file = new File(Paths.cache, "labelleaf-backup.json");
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: "application/json", UTI: "public.json", dialogTitle });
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
