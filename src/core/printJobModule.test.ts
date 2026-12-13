import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// SOURCE GUARD FOR THE ANDROID PRINT ADAPTER. Kotlin cannot run in this test process, and no Kotlin
// test harness exists in this repo, so this file guards the properties that were repaired or that must
// not regress. It reads the adapter as text. It proves the shape of the code, not the behaviour on a
// printer: a phone and a real Avery sheet still hold that.

const SRC = readFileSync(
  join(__dirname, "..", "..", "modules", "print-job", "android", "src", "main", "java", "expo", "modules", "labelprintjob", "PrintJobModule.kt"),
  "utf8"
);

describe("the Android print adapter", () => {
  it("answers the print system exactly once, even if a framework callback throws", () => {
    // The old code wrapped the callbacks in the same try as the work, so a throwing onWriteFinished drew
    // a second callback, onWriteFailed. The single answer guard closes that.
    expect(SRC).toContain("var answered = false");
    expect(SRC).toContain("fun answer(block: WriteResultCallback.() -> Unit)");
    expect(SRC).toMatch(/if \(answered\) return\s*\n\s*answered = true\s*\n\s*callback\.block\(\)/);
    // No write callback may be called outside the guard.
    expect(SRC).not.toMatch(/callback\.onWrite/);
  });

  it("honours the requested page ranges instead of printing the whole file", () => {
    expect(SRC).toContain("normalizeRanges(pages, totalPages)");
    expect(SRC).toMatch(/nextStart - 1 <= curEnd/);
    expect(SRC).toContain("PageRange(curStart, curEnd)");
    expect(SRC).toContain("for (pageIndex in range.start..range.end)");
  });

  it("copies all pages unchanged and reports ALL_PAGES only for the whole document", () => {
    expect(SRC).toContain("normalized[0].start == 0 && normalized[0].end == totalPages - 1");
    expect(SRC).toContain("answer { onWriteFinished(arrayOf(PageRange.ALL_PAGES)) }");
    expect(SRC).toContain("answer { onWriteFinished(normalized.toTypedArray()) }");
  });

  it("fails closed, with no fallback to the whole file on a bad request or an error", () => {
    expect(SRC).toContain('answer { onWriteFailed("PDF has no pages") }');
    expect(SRC).toContain('answer { onWriteFailed("No valid pages requested") }');
    expect(SRC).toMatch(/catch \(e: Throwable\) \{\s*\n\s*answer \{ onWriteFailed/);
    // The only whole file copy is the all pages branch, after the normalized range check.
    const wholeFileCopies = SRC.match(/it\.copyTo\(out\)/g) ?? [];
    expect(wholeFileCopies).toHaveLength(1);
  });

  it("checks for cancellation before the copy, between pages, and before the write", () => {
    const checks = SRC.match(/cancellationSignal\?\.isCanceled == true/g) ?? [];
    expect(checks.length).toBeGreaterThanOrEqual(4);
    expect(SRC).toContain("answer { onWriteCancelled() }");
  });

  it("renders a subset at four times the page size into an exact point size page", () => {
    expect(SRC).toContain("Bitmap.createBitmap(widthPt * 4, heightPt * 4");
    expect(SRC).toContain("bitmap.eraseColor(Color.WHITE)");
    expect(SRC).toContain("PdfDocument.PageInfo.Builder(widthPt, heightPt, outPageNum++)");
    expect(SRC).toContain("outPage.canvas.drawBitmap(bitmap, null, Rect(0, 0, widthPt, heightPt), paint)");
    expect(SRC).toContain("RENDER_MODE_FOR_PRINT");
  });

  it("closes the source page, the bitmap, and the document even when a page throws", () => {
    expect(SRC).toMatch(/finally \{\s*\n\s*if \(outPage != null\)/);
    expect(SRC).toContain("bitmap?.recycle()");
    expect(SRC).toContain("srcPage.close()");
    expect(SRC).toContain("try { doc?.close() } catch (_: Exception) {}");
  });
});
