// The print job module in modules/print-job. Android follows a job after the dialog. An iPhone
// presents the dialog itself, so a counted free print can hide the copies and page range controls.
// Looked up only when a print asks for it, and a missing module or a missing function throws: a
// counted free print must never fall back to an unrestricted dialog.
import { requireNativeModule } from "expo";
import type { PrintJobReport } from "../core/printJobs";

interface PrintJobNative {
  print: (uri: string, name: string) => Promise<string>;
  state: (jobId: string) => Promise<PrintJobReport>;
}

interface IosPrintNative {
  printPdfAsync?: (uri: string, restrictControls: boolean) => Promise<void>;
}

const native = () => requireNativeModule<PrintJobNative>("LabelLeafPrintJob");

export const startPrintJob = (uri: string, name: string): Promise<string> => native().print(uri, name);
export const printJobState = (jobId: string): Promise<PrintJobReport> => native().state(jobId);

/**
 * The iPhone print dialog for a PDF the app built. Resolves only when the system says the print
 * completed. A cancel, an error, or a native module that is not in this build all throw, so the
 * screen never reaches the count.
 */
export async function printIosPdf(uri: string, restrictControls: boolean): Promise<void> {
  const mod = requireNativeModule<IosPrintNative>("LabelLeafPrintJob");
  if (typeof mod.printPdfAsync !== "function") {
    throw new Error("The LabelLeaf print module is not in this build");
  }
  await mod.printPdfAsync(uri, restrictControls);
}
