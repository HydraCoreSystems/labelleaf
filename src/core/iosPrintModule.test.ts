import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// SOURCE GUARD FOR THE IPHONE PRINT MODULE. Swift cannot run in this test process and no iPhone
// exists on this desk, so this file guards the properties the build 2 IPA audit proved missing and
// the wiring that reaches them. It reads the module as text. It proves the shape of the code, not
// the behaviour on a printer: a phone, AirPrint, and a real sheet still hold that.
//
// The blocker: expo-print always showed the copies control and handed back no copies value, so a
// free 30 label run chosen twice in the dialog printed 60 and recorded 30.

const ROOT = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), "utf8");
const SWIFT = read("modules", "print-job", "ios", "LabelLeafPrintJobModule.swift");
const PODSPEC = read("modules", "print-job", "ios", "LabelLeafPrintJob.podspec");
const CONFIG = JSON.parse(read("modules", "print-job", "expo-module.config.json"));

describe("the iPhone print module", () => {
  it("hides copies and page range for a restricted print, and only there", () => {
    expect(SWIFT).toMatch(
      /if restrictControls \{[\s\S]*?controller\.showsNumberOfCopies = false\s*\n\s*controller\.showsPageRange = false/
    );
    expect(SWIFT.match(/showsNumberOfCopies = false/g)).toHaveLength(1);
    expect(SWIFT.match(/showsPageRange = false/g)).toHaveLength(1);
  });

  it("keeps the system controls for a paid print and calibration", () => {
    expect(SWIFT).toMatch(
      /\} else \{[\s\S]*?controller\.showsNumberOfCopies = true\s*\n\s*controller\.showsPageRange = true/
    );
  });

  it("sets both controls before the dialog is presented, on the controller that presents", () => {
    const copies = SWIFT.indexOf("controller.showsNumberOfCopies");
    const item = SWIFT.indexOf("controller.printingItem = printingData");
    const present = SWIFT.indexOf("controller.present(");
    expect(copies).toBeGreaterThan(-1);
    expect(copies).toBeLessThan(item);
    expect(item).toBeLessThan(present);
    // One controller is made, so the restricted one cannot be a different one from the shown one.
    expect(SWIFT.match(/UIPrintInteractionController\(\)/g)).toHaveLength(1);
  });

  it("resolves only on a completed print, and rejects a cancel and an error", () => {
    expect(SWIFT).toMatch(/if let error \{\s*\n\s*settle\(LabelLeafPrintFailedException/);
    expect(SWIFT).toMatch(/\} else if completed \{\s*\n\s*settle\(nil\)/);
    expect(SWIFT).toContain("settle(LabelLeafPrintIncompleteException())");
    expect(SWIFT.match(/promise\.resolve\(\)/g)).toHaveLength(1);
  });

  it("settles once, on the main queue, holding the controller until then", () => {
    expect(SWIFT).toContain('.runOnQueue(.main)');
    expect(SWIFT).toContain("DispatchQueue.main.async");
    expect(SWIFT).toMatch(/var settled = false[\s\S]*?if settled \{\s*\n\s*return\s*\n\s*\}\s*\n\s*settled = true/);
    expect(SWIFT).toContain("activeController = controller");
    expect(SWIFT.match(/activeController = nil/g)).toHaveLength(1);
  });

  it("fails closed on a second dialog, no printing, a bad PDF, no screen, and a refused presentation", () => {
    for (const guard of [
      "guard activeController == nil",
      "guard UIPrintInteractionController.isPrintingAvailable",
      "guard let printingData = pdfData(from: uri)",
      "SceneGeometry.keyWindow()?.rootViewController",
      "if !presented",
      "LabelLeafPrintNotPresentedException()",
    ]) {
      expect(SWIFT).toContain(guard);
    }
    // The app's own PDF only: a data address or a local file, PDF bytes, never a network fetch.
    expect(SWIFT).toContain('scheme == "data" || scheme == "file"');
    expect(SWIFT).toContain('Array("%PDF-".utf8)');
    expect(SWIFT).not.toContain("URLSession");
    expect(SWIFT).not.toMatch(/https?:/);
  });

  it("presents the way the installed expo-print presented, delegate and all", () => {
    expect(SWIFT).toContain("controller.present(animated: true, completionHandler: completionHandler)");
    expect(SWIFT).toContain("from: rootController.view.frame");
    expect(SWIFT).toContain("horizontalSizeClass == .regular");
    expect(SWIFT).toContain("UIPrintInteractionControllerDelegate");
    expect(SWIFT).toContain("printInteractionControllerParentViewController");
    expect(SWIFT).toContain("showsPaperSelectionForLoadedPapers = true");
    expect(SWIFT).toContain("UIPrintInfo.OutputType.general");
  });

  it("is the module the JavaScript asks for, under the name Android already uses", () => {
    expect(SWIFT).toContain('Name("LabelLeafPrintJob")');
    expect(SWIFT).toContain('AsyncFunction("printPdfAsync") { (uri: String, restrictControls: Bool, promise: Promise)');
    expect(read("src", "services", "printJob.ts")).toContain('requireNativeModule<IosPrintNative>("LabelLeafPrintJob")');
    expect(read("src", "services", "printJob.ts")).toContain('typeof mod.printPdfAsync !== "function"');
  });

  it("is declared for Apple beside the untouched Android module, with a pod the autolinking can find", () => {
    expect(CONFIG.platforms).toEqual(["apple", "android"]);
    expect(CONFIG.apple.modules).toEqual(["LabelLeafPrintJobModule"]);
    expect(CONFIG.android.modules).toEqual(["expo.modules.labelprintjob.PrintJobModule"]);
    expect(SWIFT).toContain("public final class LabelLeafPrintJobModule: Module");
    expect(PODSPEC).toContain("s.name           = 'LabelLeafPrintJob'");
    expect(PODSPEC).toContain(":ios => '16.4'");
    expect(PODSPEC).toContain("s.static_framework = true");
    expect(PODSPEC).toContain("s.dependency 'ExpoModulesCore'");
    expect(PODSPEC).toContain('s.source_files = "**/*.{h,m,swift}"');
  });
});

describe("the wiring that decides restricted or not", () => {
  it("the print screen restricts exactly the free run, and calibration never", () => {
    const print = read("src", "app", "print.tsx");
    expect(print).toContain("countedFree: !unlimited");
    expect(print.match(/countedFree:/g)).toHaveLength(1);
    const calibrate = read("src", "app", "calibrate.tsx");
    expect(calibrate).toContain("printPdf(built.bytes, { countedFree: false })");
    expect(calibrate).not.toContain("countLabels");
  });

  it("countedFree is required, so a caller cannot print without saying who owns the count", () => {
    const output = read("src", "services", "output.ts");
    expect(output).toContain("countedFree: boolean;");
    expect(output).not.toContain("countedFree?:");
    expect(output).toContain("await printIosPdf(pdfDataUri(bytes), options.countedFree)");
  });

  it("no app source reaches expo-print or any other dialog, so there is no unrestricted fallback", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) {
          const s = readFileSync(p, "utf8");
          if (s.includes("expo-print") || s.includes("printAsync")) hits.push(p.slice(ROOT.length + 1));
        }
      }
    };
    walk(join(ROOT, "src"));
    expect(hits).toEqual([]);
    // Not linked either: the unrestricted native dialog is not in the build at all.
    expect(JSON.parse(read("package.json")).dependencies).not.toHaveProperty("expo-print");
    expect(read("package-lock.json")).not.toContain("node_modules/expo-print");
  });

  it("every printPdf caller is the print screen or calibration", () => {
    const callers: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) && readFileSync(p, "utf8").includes("await printPdf(")) {
          callers.push(p.slice(ROOT.length + 1));
        }
      }
    };
    walk(join(ROOT, "src"));
    expect(callers.sort()).toEqual([join("src", "app", "calibrate.tsx"), join("src", "app", "print.tsx")]);
  });
});
