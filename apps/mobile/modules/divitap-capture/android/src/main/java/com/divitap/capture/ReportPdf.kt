package com.divitap.capture

import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.TextPaint
import android.text.TextUtils
import java.io.File
import org.json.JSONObject

/** Draws a report laid out by packages/core/src/reportPages.ts. The layout is decided there; this only paints it. */
object ReportPdf {
  fun write(docJson: String, out: File) {
    val doc = JSONObject(docJson)
    val pages = doc.getJSONArray("pages")
    val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    val text = TextPaint(Paint.ANTI_ALIAS_FLAG)
    val pdf = PdfDocument()
    try {
      for (i in 0 until pages.length()) {
        val page = pdf.startPage(PdfDocument.PageInfo.Builder(doc.getInt("w"), doc.getInt("h"), i + 1).create())
        val ops = pages.getJSONArray(i)
        for (k in 0 until ops.length()) {
          val o = ops.getJSONObject(k)
          val x = o.getDouble("x").toFloat()
          val y = o.getDouble("y").toFloat()
          val color = Color.parseColor(o.getString("c"))
          when (o.getString("op")) {
            "rect" -> {
              val w = o.getDouble("w").toFloat()
              val h = o.getDouble("h").toFloat()
              val r = minOf(o.optDouble("r", 0.0).toFloat(), w / 2, h / 2)
              fill.color = color
              page.canvas.drawRoundRect(RectF(x, y, x + w, y + h), r, r, fill)
            }
            "arc" -> {
              val r = o.getDouble("r").toFloat()
              stroke.color = color
              stroke.strokeWidth = o.getDouble("sw").toFloat()
              page.canvas.drawArc(RectF(x - r, y - r, x + r, y + r), o.getDouble("from").toFloat(), o.getDouble("sweep").toFloat(), false, stroke)
            }
            "text" -> {
              text.color = color
              text.textSize = o.getDouble("s").toFloat()
              text.typeface = if (o.optBoolean("b")) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
              text.textAlign = when (o.optString("a")) {
                "c" -> Paint.Align.CENTER
                "r" -> Paint.Align.RIGHT
                else -> Paint.Align.LEFT
              }
              val shown = TextUtils.ellipsize(o.getString("t"), text, o.getDouble("w").toFloat(), TextUtils.TruncateAt.END)
              page.canvas.drawText(shown, 0, shown.length, x, y, text)
            }
          }
        }
        pdf.finishPage(page)
      }
      out.outputStream().use { pdf.writeTo(it) }
    } finally {
      pdf.close()
    }
  }
}
