import ExpoModulesCore

/**
 Prints a PDF through the iPhone system print dialog, with the dialog controls LabelLeaf asks for.

 expo-print cannot do this: the installed expo-print 58.0.8 always shows the copies control
 and never touches the page range, and it hands back no copies value. A free grower could print a
 30 label run twice in the dialog while the app recorded 30. So a counted free print comes here with
 `restrictControls` true, and the copies control and the page range control are both hidden: the run
 that passed the free count gate is the run that prints, once, whole. A paid print and the calibration
 test sheet come here with `restrictControls` false and keep the system controls, because a subscriber
 is unlimited and calibration never counts.

 The promise resolves only when the system says the print completed. A cancel, an error, no printer
 support, a bad PDF, no screen to present from, a dialog that will not present, or a second print while
 one is already open all reject, so the screen never reaches the count. One settlement only, on the
 main queue, and the controller is held until that settlement.

 Presentation, the delegate, the print info, and the data item follow the installed expo-print iOS
 source, so the dialog behaves the way the shipped build's dialog behaved apart from the two controls.
 */
public final class LabelLeafPrintJobModule: Module {
  private let printDelegate = LabelLeafPrintDelegate()
  private var activeController: UIPrintInteractionController?

  public func definition() -> ModuleDefinition {
    Name("LabelLeafPrintJob")

    AsyncFunction("printPdfAsync") { (uri: String, restrictControls: Bool, promise: Promise) in
      self.presentPrint(uri: uri, restrictControls: restrictControls, promise: promise)
    }
    .runOnQueue(.main)
  }

  private func presentPrint(uri: String, restrictControls: Bool, promise: Promise) {
    guard activeController == nil else {
      promise.reject(LabelLeafPrintAlreadyOpenException())
      return
    }
    guard UIPrintInteractionController.isPrintingAvailable else {
      promise.reject(LabelLeafPrintingUnavailableException())
      return
    }
    guard let printingData = pdfData(from: uri) else {
      promise.reject(LabelLeafInvalidPdfException())
      return
    }
    guard let rootController = SceneGeometry.keyWindow()?.rootViewController else {
      promise.reject(LabelLeafViewControllerNotFoundException())
      return
    }

    let controller = UIPrintInteractionController()
    controller.delegate = printDelegate

    let printInfo = UIPrintInfo.printInfo()
    printInfo.outputType = UIPrintInfo.OutputType.general
    printInfo.jobName = "LabelLeaf labels"
    printInfo.duplex = UIPrintInfo.Duplex.longEdge
    printInfo.orientation = UIPrintInfo.Orientation.portrait
    controller.printInfo = printInfo
    controller.showsPaperSelectionForLoadedPapers = true

    if restrictControls {
      // The counted free run prints once and whole. No copies control, no page range control.
      controller.showsNumberOfCopies = false
      controller.showsPageRange = false
    } else {
      // Paid and calibration keep the system controls.
      controller.showsNumberOfCopies = true
      controller.showsPageRange = true
    }

    controller.printingItem = printingData
    activeController = controller

    // One settlement only. The controller is released here and nowhere else, so it is held for the
    // whole dialog, and a completion that arrives after a refused presentation cannot answer again.
    var settled = false
    func settle(_ failure: Exception?) {
      if settled {
        return
      }
      settled = true
      activeController = nil
      if let failure {
        promise.reject(failure)
      } else {
        promise.resolve()
      }
    }

    let completionHandler = { (_: UIPrintInteractionController, completed: Bool, error: Error?) in
      DispatchQueue.main.async {
        if let error {
          settle(LabelLeafPrintFailedException(error.localizedDescription))
        } else if completed {
          settle(nil)
        } else {
          // Cancelled. Nothing printed, so nothing may count.
          settle(LabelLeafPrintIncompleteException())
        }
      }
    }

    let presented: Bool
    if rootController.traitCollection.horizontalSizeClass == .regular {
      presented = controller.present(
        from: rootController.view.frame,
        in: rootController.view,
        animated: true,
        completionHandler: completionHandler
      )
    } else {
      presented = controller.present(animated: true, completionHandler: completionHandler)
    }
    if !presented {
      settle(LabelLeafPrintNotPresentedException())
    }
  }

  /**
   The PDF bytes the app itself built, as a data address or a local file. Nothing is fetched over a
   network, and anything that is not a PDF is refused before a dialog can open.
   */
  private func pdfData(from uri: String) -> Data? {
    guard let url = URL(string: uri),
      let scheme = url.scheme?.lowercased(),
      scheme == "data" || scheme == "file",
      let data = try? Data(contentsOf: url),
      Array(data.prefix(5)) == Array("%PDF-".utf8)
    else {
      return nil
    }
    return data
  }
}

// The module cannot inherit from the print delegate protocol due to inheritance conflicts with Module,
// the same shape the installed expo-print source uses. The delegate names the screen to present from.
class LabelLeafPrintDelegate: NSObject, UIPrintInteractionControllerDelegate {
  private func getViewController() -> UIViewController? {
    let provider = ModuleRegistryProvider()
    let moduleRegistry = provider.moduleRegistry()
    let utils = moduleRegistry.getModuleImplementingProtocol(EXUtilitiesInterface.self) as? EXUtilitiesInterface
    return utils?.currentViewController()
  }

  func printInteractionControllerParentViewController(_ printInteractionController: UIPrintInteractionController) -> UIViewController? {
    return getViewController()
  }
}

internal final class LabelLeafPrintAlreadyOpenException: Exception {
  override var reason: String {
    "A print dialog is already open"
  }
}

internal final class LabelLeafPrintingUnavailableException: Exception {
  override var reason: String {
    "Printing is not available on this phone"
  }
}

internal final class LabelLeafInvalidPdfException: Exception {
  override var reason: String {
    "The file to print is not a PDF"
  }
}

internal final class LabelLeafViewControllerNotFoundException: Exception {
  override var reason: String {
    "Could not find the current view controller"
  }
}

internal final class LabelLeafPrintNotPresentedException: Exception {
  override var reason: String {
    "The print dialog could not be opened"
  }
}

internal final class LabelLeafPrintIncompleteException: Exception {
  override var reason: String {
    "Printing did not complete"
  }
}

internal final class LabelLeafPrintFailedException: GenericException<String?> {
  override var reason: String {
    "Printing job encountered an error: '\(param ?? "unknown error")'"
  }
}
