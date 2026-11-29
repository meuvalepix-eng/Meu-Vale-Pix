package br.com.meuvalepix.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import org.json.JSONObject
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter

object CouponBitmapGenerator {
    fun fromCouponJson(json: String): Bitmap {
        require(json.isNotBlank() && json.length <= 10_000) { "Dados do cupom inválidos." }
        val data = JSONObject(json)
        val code = data.optString("code").take(40)
        val url = data.optString("url").take(2_000)
        val purchaseAmountCents = data.optInt("purchaseAmountCents", 0)
        val prizeAmountCents = data.optInt("prizeAmountCents", 0)
        require(code.isNotBlank() && url.startsWith("https://") && purchaseAmountCents > 0) { "QR Code do cupom inválido." }

        val width = 384
        val height = 570
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textAlign = Paint.Align.CENTER
        }

        paint.typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD)
        paint.textSize = 27f
        canvas.drawText("MEU VALE PIX", width / 2f, 42f, paint)
        paint.typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL)
        paint.textSize = 18f
        canvas.drawText("CUPOM DE BENEFÍCIO", width / 2f, 72f, paint)
        paint.textSize = 17f
        canvas.drawText("Compra: ${formatMoney(purchaseAmountCents)}", width / 2f, 100f, paint)

        val matrix = QRCodeWriter().encode(url, BarcodeFormat.QR_CODE, 280, 280)
        val qr = Bitmap.createBitmap(280, 280, Bitmap.Config.ARGB_8888)
        for (y in 0 until 280) {
            for (x in 0 until 280) {
                qr.setPixel(x, y, if (matrix[x, y]) Color.BLACK else Color.WHITE)
            }
        }
        canvas.drawBitmap(qr, 52f, 112f, paint)
        qr.recycle()

        paint.typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.BOLD)
        paint.textSize = 21f
        canvas.drawText(code, width / 2f, 430f, paint)
        paint.typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL)
        paint.textSize = 17f
        canvas.drawText("Leia o QR Code para consultar", width / 2f, 465f, paint)
        canvas.drawText("o resultado do seu cupom.", width / 2f, 490f, paint)
        paint.textSize = 14f
        if (prizeAmountCents > 0) canvas.drawText("Prêmio: ${formatMoney(prizeAmountCents)}", width / 2f, 520f, paint)
        canvas.drawText("Guarde este comprovante.", width / 2f, 545f, paint)
        return bitmap
    }

    private fun formatMoney(cents: Int): String {
        val reais = cents / 100
        val remainder = cents % 100
        return "R$ " + reais.toString() + "," + remainder.toString().padStart(2, '0')
    }
}
