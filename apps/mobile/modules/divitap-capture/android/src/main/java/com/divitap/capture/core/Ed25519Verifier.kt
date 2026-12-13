package com.divitap.capture.core

import java.math.BigInteger
import java.security.MessageDigest

/**
 * Pure RFC 8032 Ed25519 signature verifier working consistently across Android API 24+ and JVM tests.
 */
object Ed25519Verifier {
  private val P: BigInteger = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19))
  private val L: BigInteger =
    BigInteger.ONE.shiftLeft(252).add(BigInteger("27742317777372353535851937790883648493"))
  private val D: BigInteger = BigInteger.valueOf(-121665)
    .multiply(BigInteger.valueOf(121666).modInverse(P))
    .mod(P)
  private val D2: BigInteger = D.multiply(BigInteger.valueOf(2)).mod(P)
  private val I: BigInteger = BigInteger.valueOf(2).modPow(P.subtract(BigInteger.ONE).divide(BigInteger.valueOf(4)), P)

  private data class ExtPoint(
    val x: BigInteger,
    val y: BigInteger,
    val z: BigInteger,
    val t: BigInteger
  )

  private val IDENTITY = ExtPoint(BigInteger.ZERO, BigInteger.ONE, BigInteger.ONE, BigInteger.ZERO)

  private val BASE_POINT: ExtPoint by lazy {
    val by = BigInteger.valueOf(4).multiply(BigInteger.valueOf(5).modInverse(P)).mod(P)
    val bx = recoverX(by, 0) ?: error("Invalid Ed25519 base point")
    ExtPoint(bx, by, BigInteger.ONE, bx.multiply(by).mod(P))
  }

  private fun recoverX(y: BigInteger, sign: Int): BigInteger? {
    val y2 = y.multiply(y).mod(P)
    val u = y2.subtract(BigInteger.ONE).mod(P)
    val v = D.multiply(y2).add(BigInteger.ONE).mod(P)
    if (v == BigInteger.ZERO) return null
    val x2 = u.multiply(v.modInverse(P)).mod(P)
    if (x2 == BigInteger.ZERO) {
      return if (sign == 1) null else BigInteger.ZERO
    }
    var x = x2.modPow(P.add(BigInteger.valueOf(3)).divide(BigInteger.valueOf(8)), P)
    if (x.multiply(x).mod(P) != x2) {
      x = x.multiply(I).mod(P)
    }
    if (x.multiply(x).mod(P) != x2) {
      return null
    }
    val xParity = if (x.testBit(0)) 1 else 0
    return if (xParity != sign) P.subtract(x) else x
  }

  private fun decodeLittleEndian(bytes: ByteArray, clearTopBit: Boolean = false): BigInteger {
    val copy = bytes.copyOf()
    if (clearTopBit && copy.isNotEmpty()) {
      copy[copy.size - 1] = (copy[copy.size - 1].toInt() and 0x7F).toByte()
    }
    copy.reverse()
    return BigInteger(1, copy)
  }

  private fun decodePoint(bytes: ByteArray): ExtPoint? {
    if (bytes.size != 32) return null
    val y = decodeLittleEndian(bytes, clearTopBit = true)
    if (y >= P) return null
    val sign = (bytes[31].toInt() ushr 7) and 1
    val x = recoverX(y, sign) ?: return null
    return ExtPoint(x, y, BigInteger.ONE, x.multiply(y).mod(P))
  }

  private fun pointAdd(p1: ExtPoint, p2: ExtPoint): ExtPoint {
    val a = p1.y.subtract(p1.x).mod(P).multiply(p2.y.subtract(p2.x).mod(P)).mod(P)
    val b = p1.y.add(p1.x).mod(P).multiply(p2.y.add(p2.x).mod(P)).mod(P)
    val c = D2.multiply(p1.t).mod(P).multiply(p2.t).mod(P)
    val d = BigInteger.valueOf(2).multiply(p1.z).mod(P).multiply(p2.z).mod(P)
    val e = b.subtract(a).mod(P)
    val f = d.subtract(c).mod(P)
    val g = d.add(c).mod(P)
    val h = b.add(a).mod(P)
    return ExtPoint(
      x = e.multiply(f).mod(P),
      y = g.multiply(h).mod(P),
      z = f.multiply(g).mod(P),
      t = e.multiply(h).mod(P)
    )
  }

  private fun scalarMult(point: ExtPoint, scalar: BigInteger): ExtPoint {
    var acc = IDENTITY
    var cur = point
    val bits = scalar.bitLength()
    for (i in 0 until bits) {
      if (scalar.testBit(i)) {
        acc = pointAdd(acc, cur)
      }
      cur = pointAdd(cur, cur)
    }
    return acc
  }

  private fun pointsEqual(p1: ExtPoint, p2: ExtPoint): Boolean {
    val xEq = p1.x.multiply(p2.z).mod(P) == p2.x.multiply(p1.z).mod(P)
    val yEq = p1.y.multiply(p2.z).mod(P) == p2.y.multiply(p1.z).mod(P)
    return xEq && yEq
  }

  fun hexToBytes(hex: String): ByteArray? {
    val clean = hex.trim().lowercase()
    if (clean.length % 2 != 0 || clean.isEmpty()) return null
    val out = ByteArray(clean.length / 2)
    for (i in out.indices) {
      val hi = Character.digit(clean[i * 2], 16)
      val lo = Character.digit(clean[i * 2 + 1], 16)
      if (hi < 0 || lo < 0) return null
      out[i] = ((hi shl 4) or lo).toByte()
    }
    return out
  }

  fun verify(publicKey: ByteArray, message: ByteArray, signature: ByteArray): Boolean {
    if (publicKey.size != 32 || signature.size != 64) return false
    val aPoint = decodePoint(publicKey) ?: return false
    val rBytes = signature.copyOfRange(0, 32)
    val sBytes = signature.copyOfRange(32, 64)
    val sScalar = decodeLittleEndian(sBytes)
    if (sScalar < BigInteger.ZERO || sScalar >= L) return false
    val rPoint = decodePoint(rBytes) ?: return false

    val sha512 = MessageDigest.getInstance("SHA-512")
    sha512.update(rBytes)
    sha512.update(publicKey)
    sha512.update(message)
    val hScalar = decodeLittleEndian(sha512.digest()).mod(L)

    val lhs = scalarMult(BASE_POINT, sScalar)
    val rhs = pointAdd(rPoint, scalarMult(aPoint, hScalar))
    return pointsEqual(lhs, rhs)
  }
}
