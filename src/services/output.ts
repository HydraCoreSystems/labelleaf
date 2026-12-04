import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { pdfDataUri } from "../pdf/base64";

/**
 * Opens the system print dialog with the exact size PDF.
 *
 * Android prints from a file in the cache. expo-print there names the print job after the last part of
 * the address, and a data address has no parts, so the whole encoded PDF would become the job name and
 * the suggested "Save as PDF" file name. The file stays in the cache because Android reads it after this
 * returns, and the next print replaces it.
 */
export async function printPdf(bytes: Uint8Array): Promise<void> {
  if (Platform.OS === "android") {
    const file = new File(Paths.cache, "labelleaf-labels.pdf");
    file.create({ overwrite: true });
    await file.write(bytes);
    await Print.printAsync({ uri: file.uri });
    return;
  }
  await Print.printAsync({ uri: pdfDataUri(bytes) });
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
