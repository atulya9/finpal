package site.finpal.sms

/**
 * A closed app can post a notification, but it cannot run the JavaScript parser.
 * This admits only a known bank header that already looks like a payment, so an
 * OTP or a personal text stays quiet. The parsed alert replaces this card later.
 */
internal object BankAlert {
  private val hyphenated = Regex("""^[A-Z]{2}-([A-Z0-9]{3,9})(?:-([STPG]))?$""")
  private val headerOnly = Regex("""^([A-Z0-9]{3,9})(?:-([STPG]))?$""")
  private val legacy = Regex("""^[A-Z]{2}[A-Z0-9]{4,7}$""")
  private val phone = Regex("""^\+?[\d\s-]{7,}$""")
  private val money = Regex(
    """(?i)(?:(?:rs\.?|inr|₹)\s*\d|\b(?:debited|credited|spent|withdrawn|received|transferred|purchase|paid)\b)""",
  )

  /** Exact registered headers. A brand prefix alone is not enough. Equals `BANK_HEADERS` in
   * `sender.ts`; `sender.test.ts` fails when the two drift. */
  private val headers = setOf(
    "HDFC", "HDFCBK", "HDFCBANK", "HDFCBN",
    "ICICI", "ICICIB", "ICICIBK", "ICICIBANK", "ICICIT", "ICICIS", "ICICIO", "ICICBK", "ICIBNK", "ICBANK",
    "SBI", "SBIBK", "SBIBNK", "SBIINB", "SBIUPI", "SBIPSG", "SBICMP", "SBICRD", "MYSBIC", "SBICGV", "SBIDGT", "SBIISD", "SBYONO",
    "ATMSBI", "CBSSBI",
    "AXIS", "AXISBK", "AXISB", "AXISMR", "AXSFIN",
    "KOTAK", "KOTAKB", "KOTAKBANK", "KTKREM",
    "IDFC", "IDFCBK", "IDFCFB", "IDFCIT", "IDFCTS", "IDFCCM",
    "YESBNK", "YESBK",
    "INDUS", "INDUSA", "INDUSB", "INDUSO",
    "PNBBNK", "PNBSMS", "PNBINB", "PNBCCD",
    "BOBSMS", "BOBTXN", "BOBIBK", "BARB", "BARBSM", "BARBNK",
    "CANBNK", "CNRBNK", "CAANBK",
    "UNIONB", "UBISMS", "UBIN", "UBINBK",
    "BOIIND", "BOIBNK", "BOISMS",
    "INDBNK",
    "FEDBNK", "FEDBK",
    "HSBC", "HSBCIN", "HSBCIM", "HSBCBK",
    "SCBANK", "SCBLIN",
    "CITIB", "CITIBK",
    "DBSBN", "DBSBNK",
    "RBLBNK", "RBLCRD",
    "AMEX", "AMEXIN", "AMEXBK",
    "ONECRD", "PAYTMB", "AUBANK",
    "SBMIND", "SBMBNK",
    // TRAI header list of 16 Jun 2020: PSU, private, small finance, payments and foreign banks.
    "CENTBK", "CBIOTP", "IOBANK", "IOBBNK", "IOBATM", "UCOBNK", "MAHABK", "PSBANK", "IDBIBK",
    "BDNSMS", "SIBSMS", "SIBCNP", "CUBANK", "CUBLTD", "KVBANK", "KTKBNK", "KBLBNK", "CSBBNK",
    "DCBBNK", "DHANBK", "JKBANK",
    "EQUTAS", "EQBANK", "UJJIVN", "UJVNBP", "JANABK", "JANATX", "JANATR", "ESAFSF", "ESAFPB",
    "SSBFNK", "UTKSFB", "UTKBNK", "AUBMSG", "AUBSMS",
    "AIRBNK", "IPBMSG", "IPBOTP", "FINOPB", "FINOBK", "NSDLPB",
    "DEUTBK",
    "SVCTXN", "SVCINF", "TJSBNK", "ACBLBK", "KCBANK",
    "SLCEIT", "COSMOS", "SARBNK",
  )

  fun admit(sender: String, body: String): String? {
    val header = header(sender) ?: return null
    if (header !in headers) return null
    if (!money.containsMatchIn(body)) return null
    return header
  }

  fun firstLine(body: String): String {
    val line = body.replace(Regex("""\s+"""), " ").trim()
    if (line.length <= 140) return line
    return line.take(139).trimEnd() + "…"
  }

  private fun header(sender: String): String? {
    val upper = sender.trim().uppercase()
    if (upper.isEmpty() || phone.matches(upper)) return null
    hyphenated.matchEntire(upper)?.let { match ->
      if (match.groupValues[2] == "P") return null
      return match.groupValues[1]
    }
    headerOnly.matchEntire(upper)?.let { match ->
      if (match.groupValues[2] == "P") return null
      return match.groupValues[1]
    }
    if (!legacy.matches(upper)) return null
    if (upper in headers) return upper
    val stripped = upper.drop(2)
    return stripped.takeIf { it in headers }
  }
}
