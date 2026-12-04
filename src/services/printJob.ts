// The Android print job module in modules/print-job. Looked up only when Android asks for it.
import { requireNativeModule } from "expo";
import type { PrintJobState } from "../core/printJobs";

interface PrintJobNative {
  print: (uri: string, name: string) => Promise<string>;
  state: (jobId: string) => Promise<PrintJobState>;
}

const native = () => requireNativeModule<PrintJobNative>("LabelLeafPrintJob");

export const startPrintJob = (uri: string, name: string): Promise<string> => native().print(uri, name);
export const printJobState = (jobId: string): Promise<PrintJobState> => native().state(jobId);
