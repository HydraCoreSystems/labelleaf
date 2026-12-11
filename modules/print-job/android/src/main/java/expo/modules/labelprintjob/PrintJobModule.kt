package expo.modules.labelprintjob

import android.content.Context
import android.graphics.pdf.PdfRenderer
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
 * looks the same as a finished one. LabelLeaf counts labels only for a job that reports completed, and
 * counts the copies and the pages the grower chose in the print window.
 *
 * Android keeps a finished job's final state only while the app's process lives. A job that cannot be
 * found answers "unknown", which the app never counts.
 */
class PrintJobModule : Module() {
  private val jobs = HashMap<String, PrintJob>()
  private val files = HashMap<String, File>()

  override fun definition() = ModuleDefinition {
    Name("LabelLeafPrintJob")

    // Opens the print dialog and answers with the job's id. The file is this job's own.
    AsyncFunction("print") { uri: String, name: String ->
      val file = File(Uri.parse(uri).path ?: throw PrintUnavailableException("No file to print"))
      if (!file.isFile) throw PrintUnavailableException("No file to print")
      sweepOldFiles(file.parentFile)
      // The dialog can only be opened from an activity.
      val manager = appContext.throwingActivity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
        ?: throw PrintUnavailableException("Printing is not available on this phone")
      val attributes = PrintAttributes.Builder()
        .setMediaSize(PrintAttributes.MediaSize.NA_LETTER)
        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
        .build()
      val job = manager.print(name, PdfFileAdapter(file, name), attributes)
      val id = job.id?.toString() ?: throw PrintUnavailableException("The print job did not start")
      jobs[id] = job
      files[id] = file
      return@AsyncFunction id
    }.runOnQueue(Queues.MAIN)

    // The job's state, the copies chosen, and the page ranges chosen (flat start and end pairs).
    AsyncFunction("state") { id: String ->
      return@AsyncFunction reportOf(id)
    }.runOnQueue(Queues.MAIN)
  }

  private fun reportOf(id: String): Map<String, Any?> {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val job = jobs[id]
      ?: (context.getSystemService(Context.PRINT_SERVICE) as? PrintManager)
        ?.printJobs?.firstOrNull { it.id?.toString() == id }
      ?: return mapOf("state" to "unknown")
    val info = job.info
    val state = when (info.state) {
      PrintJobInfo.STATE_CREATED -> "created"
      PrintJobInfo.STATE_QUEUED -> "queued"
      PrintJobInfo.STATE_STARTED -> "started"
      PrintJobInfo.STATE_BLOCKED -> "blocked"
      PrintJobInfo.STATE_COMPLETED -> "completed"
      PrintJobInfo.STATE_FAILED -> "failed"
      PrintJobInfo.STATE_CANCELED -> "cancelled"
      else -> "unknown"
    }
    // A finished job no longer needs its file. A failed one is restarted from the spooler's own copy.
    if (state == "completed" || state == "cancelled") {
      files.remove(id)?.delete()
      jobs.remove(id)
    }
    val pages = info.pages?.flatMap { listOf(it.start, it.end) }
    return mapOf("state" to state, "copies" to info.copies, "pages" to pages)
  }

  /** Print files of earlier jobs that nothing is waiting for. */
  private fun sweepOldFiles(dir: File?) {
    val cutoff = System.currentTimeMillis() - 3L * 24 * 3600 * 1000
    dir?.listFiles { f -> f.name.startsWith("labelleaf-labels-") && f.name.endsWith(".pdf") && f.lastModified() < cutoff }
      ?.forEach { it.delete() }
  }
}

/** Hands a finished PDF file to the print system as it is, and tells it the real page count. */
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
    val pages = pageCount()
    val builder = PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
    if (pages > 0) builder.setPageCount(pages)
    callback.onLayoutFinished(builder.build(), true)
  }

  override fun onWrite(
    pages: Array<out PageRange>,
    destination: ParcelFileDescriptor,
    cancellationSignal: CancellationSignal?,
    callback: WriteResultCallback
  ) {
    // The whole file is written. The pages the grower picked are read back from the finished job,
    // and only those pages are counted.
    Thread {
      try {
        FileOutputStream(destination.fileDescriptor).use { out -> file.inputStream().use { it.copyTo(out) } }
        callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
      } catch (e: Exception) {
        callback.onWriteFailed(e.localizedMessage)
      }
    }.start()
  }

  private fun pageCount(): Int {
    var fd: ParcelFileDescriptor? = null
    var renderer: PdfRenderer? = null
    return try {
      fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
      renderer = PdfRenderer(fd)
      renderer.pageCount
    } catch (e: Exception) {
      0
    } finally {
      try { renderer?.close() } catch (e: Exception) {}
      try { fd?.close() } catch (e: Exception) {}
    }
  }
}
