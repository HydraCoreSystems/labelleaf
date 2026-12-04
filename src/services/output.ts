import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { PrintResult } from "../core/printJobs";
import { pdfDataUri } from "../pdf/base64";
import { startPrintJob } from "./printJob";

/**
 * Opens the system print dialog with the exact size PDF.
 *
 * On an iPhone this returns when the print has gone through, and throws if it was cancelled. Android's
 * dialog gives no such answer, so there it goes through LabelLeaf's own print job module and returns
 * the job to follow. Nothing is known to have printed yet.
 *
 * Android prints from a file in the cache, which the next print replaces.
 */
export async function printPdf(bytes: Uint8Array): Promise<PrintResult> {
  if (Platform.OS === "android") {
    const file = new File(Paths.cache, "labelleaf-labels.pdf");
    file.create({ overwrite: true });
    await file.write(bytes);
    return { kind: "job", jobId: await startPrintJob(file.uri, "labelleaf-labels.pdf") };
  }
  await Print.printAsync({ uri: pdfDataUri(bytes) });
  return { kind: "done" };
}

/** Saves the queue as a CSV file and opens the share sheet. */
export async function shareCsv(csv: string, dialogTitle: string): Promise<void> {
  const file = new File(Paths.cache, "labelleaf-labels.csv");
  file.create({ overwrite: true });
  await file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: "text/csv",
    UTI: "public.comma-separated-values-text",
    dialogTitle,
  });
}
