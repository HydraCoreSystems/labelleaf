package expo.modules.labelprintjob

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintJob
import android.print.PrintJobInfo
import android.print.PrintManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

private class PrintUnavailableException(message: String) : CodedException(message)

/**
 * Prints a PDF file through Android's print dialog and reports what became of the job.
 *
 * expo-print cannot do this: on Android it answers as soon as the dialog opens, so a cancelled print
 * looks the same as a finished one. LabelLeaf counts labels only for a job that reports completed.
 *
 * Android keeps a finished job's final state only while the app's process lives. A job that cannot be
 * found answers "unknown", which the app never counts.
 */
class PrintJobModule : Module() {
  private val jobs = HashMap<String, PrintJob>()

  override fun definition() = ModuleDefinition {
    Name("LabelLeafPrintJob")

    // Opens the print dialog and answers with the job's id.
    AsyncFunction("print") { uri: String, name: String ->
      val file = File(Uri.parse(uri).path ?: throw PrintUnavailableException("No file to print"))
      if (!file.isFile) throw PrintUnavailableException("No file to print")
      // The dialog can only be opened from an activity.
      val manager = appContext.throwingActivity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
        ?: throw PrintUnavailableException("Printing is not available on this phone")
      val attributes = PrintAttributes.Builder()
        .setMediaSize(PrintAttributes.MediaSize.UNKNOWN_PORTRAIT)
        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
        .build()
      val job = manager.print(name, PdfFileAdapter(file, name), attributes)
      val id = job.id?.toString() ?: throw PrintUnavailableException("The print job did not start")
      jobs[id] = job
      return@AsyncFunction id
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("state") { id: String ->
      return@AsyncFunction stateOf(id)
    }.runOnQueue(Queues.MAIN)
  }

  private fun stateOf(id: String): String {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val job = jobs[id]
      ?: (context.getSystemService(Context.PRINT_SERVICE) as? PrintManager)
        ?.printJobs?.firstOrNull { it.id?.toString() == id }
      ?: return "unknown"
    return when (job.info.state) {
      PrintJobInfo.STATE_CREATED -> "created"
      PrintJobInfo.STATE_QUEUED -> "queued"
      PrintJobInfo.STATE_STARTED -> "started"
      PrintJobInfo.STATE_BLOCKED -> "blocked"
      PrintJobInfo.STATE_COMPLETED -> "completed"
      PrintJobInfo.STATE_FAILED -> "failed"
      PrintJobInfo.STATE_CANCELED -> "cancelled"
      else -> "unknown"
    }
  }
}

/** Hands a finished PDF file to the print system as it is. */
private class PdfFileAdapter(private val file: File, private val name: String) : PrintDocumentAdapter() {
  override fun onLayout(
    oldAttributes: PrintAttributes?,
    newAttributes: PrintAttributes,
    cancellationSignal: CancellationSignal?,
    callback: LayoutResultCallback,
    extras: Bundle?
  ) {
    if (cancellationSignal?.isCanceled == true) {
      callback.onLayoutCancelled()
      return
    }
    val info = PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build()
    callback.onLayoutFinished(info, true)
  }

  override fun onWrite(
    pages: Array<out PageRange>,
    destination: ParcelFileDescriptor,
    cancellationSignal: CancellationSignal?,
    callback: WriteResultCallback
  ) {
    Thread {
      try {
        FileOutputStream(destination.fileDescriptor).use { out -> file.inputStream().use { it.copyTo(out) } }
        callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
      } catch (e: Exception) {
        callback.onWriteFailed(e.localizedMessage)
      }
    }.start()
  }
}
