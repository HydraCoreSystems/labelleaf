package expo.modules.labelprintjob

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.pdf.PdfDocument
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

/**
 * Hands a finished PDF file to the print system: tells it the real page count, copies the original
 * vector PDF unchanged when all pages are requested, and writes only the requested pages when a subset
 * is requested.
 */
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
    // All pages writes the original vector PDF unchanged and reports ALL_PAGES. A subset renders and
    // writes only the requested pages in order, failing closed on empty ranges or errors.
    Thread {
      var fd: ParcelFileDescriptor? = null
      var renderer: PdfRenderer? = null
      var doc: PdfDocument? = null
      // One answer only. If the framework callback itself throws, the catch below must not answer again.
      var answered = false
      fun answer(block: WriteResultCallback.() -> Unit) {
        if (answered) return
        answered = true
        callback.block()
      }
      try {
        if (cancellationSignal?.isCanceled == true) {
          answer { onWriteCancelled() }
          return@Thread
        }
        fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        renderer = PdfRenderer(fd)
        val totalPages = renderer.pageCount
        if (totalPages <= 0) {
          answer { onWriteFailed("PDF has no pages") }
          return@Thread
        }
        val normalized = normalizeRanges(pages, totalPages)
        if (normalized.isEmpty()) {
          answer { onWriteFailed("No valid pages requested") }
          return@Thread
        }
        val allPages = normalized.size == 1 && normalized[0].start == 0 && normalized[0].end == totalPages - 1
        if (allPages) {
          if (cancellationSignal?.isCanceled == true) {
            answer { onWriteCancelled() }
            return@Thread
          }
          FileOutputStream(destination.fileDescriptor).use { out -> file.inputStream().use { it.copyTo(out) } }
          answer { onWriteFinished(arrayOf(PageRange.ALL_PAGES)) }
          return@Thread
        }

        doc = PdfDocument()
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        var outPageNum = 1
        for (range in normalized) {
          for (pageIndex in range.start..range.end) {
            if (cancellationSignal?.isCanceled == true) {
              answer { onWriteCancelled() }
              return@Thread
            }
            val srcPage = renderer.openPage(pageIndex)
            var bitmap: Bitmap? = null
            var outPage: PdfDocument.Page? = null
            try {
              val widthPt = srcPage.width
              val heightPt = srcPage.height
              if (widthPt <= 0 || heightPt <= 0) {
                throw IllegalStateException("Invalid PDF page size")
              }
              bitmap = Bitmap.createBitmap(widthPt * 4, heightPt * 4, Bitmap.Config.ARGB_8888)
              bitmap.eraseColor(Color.WHITE)
              srcPage.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
              val pageInfo = PdfDocument.PageInfo.Builder(widthPt, heightPt, outPageNum++).create()
              outPage = doc.startPage(pageInfo)
              outPage.canvas.drawBitmap(bitmap, null, Rect(0, 0, widthPt, heightPt), paint)
              doc.finishPage(outPage)
              outPage = null
            } finally {
              if (outPage != null) {
                try { doc.finishPage(outPage) } catch (_: Exception) {}
              }
              bitmap?.recycle()
              srcPage.close()
            }
          }
        }
        if (cancellationSignal?.isCanceled == true) {
          answer { onWriteCancelled() }
          return@Thread
        }
        FileOutputStream(destination.fileDescriptor).use { out -> doc.writeTo(out) }
        answer { onWriteFinished(normalized.toTypedArray()) }
      } catch (e: Throwable) {
        answer { onWriteFailed(e.localizedMessage ?: e.message ?: "Could not write PDF") }
      } finally {
        try { doc?.close() } catch (_: Exception) {}
        try { renderer?.close() } catch (_: Exception) {}
        try { fd?.close() } catch (_: Exception) {}
      }
    }.start()
  }

  private fun normalizeRanges(pages: Array<out PageRange>, pageCount: Int): List<PageRange> {
    if (pageCount <= 0 || pages.isEmpty()) return emptyList()
    if (pages.any { it == PageRange.ALL_PAGES }) return listOf(PageRange(0, pageCount - 1))

    val clamped = ArrayList<Pair<Int, Int>>()
    for (r in pages) {
      val start = maxOf(0, r.start)
      val end = minOf(pageCount - 1, r.end)
      if (start <= end) clamped.add(start to end)
    }
    if (clamped.isEmpty()) return emptyList()

    clamped.sortWith(compareBy({ it.first }, { it.second }))
    val merged = ArrayList<PageRange>()
    var curStart = clamped[0].first
    var curEnd = clamped[0].second
    for (i in 1 until clamped.size) {
      val (nextStart, nextEnd) = clamped[i]
      if (nextStart - 1 <= curEnd) {
        if (nextEnd > curEnd) curEnd = nextEnd
      } else {
        merged.add(PageRange(curStart, curEnd))
        curStart = nextStart
        curEnd = nextEnd
      }
    }
    merged.add(PageRange(curStart, curEnd))
    return merged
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
