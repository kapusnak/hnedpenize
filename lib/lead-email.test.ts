import assert from "node:assert/strict"
import { test } from "node:test"

import { buildLeadEmails, type LeadPayload } from "./lead-email.ts"

function build(overrides: Partial<LeadPayload> & { ip?: string } = {}) {
  return buildLeadEmails({
    source: "calculator",
    phone: "+420777111222",
    email: "jan@example.cz",
    name: "Jan Novák",
    amount: 50000,
    ip: "37.188.157.84",
    ...overrides,
  })
}

test("real-estate and other asset types keep the address row and skip car rows", () => {
  for (const assetType of ["Nemovitost", "Jiné", undefined]) {
    const mail = build({
      assetType,
      serviceType: "Zpětný leasing",
      propertyAddress: "Hlavní 1, Praha",
      vehicleModel: "should-not-appear",
      vehicleYear: "2006",
      vehicleMileage: "230636",
      vehicleVin: "VF1BG4HBE36060791",
      contractDurationMonths: "36",
    })
    assert.match(mail.notifyText, /Adresa nemovitosti: Hlavní 1, Praha/)
    assert.match(mail.notifyHtml, /Adresa nemovitosti:/)
    assert.match(mail.notifyHtml, /Hlavní 1, Praha/)
    assert.doesNotMatch(mail.notifyText, /Značka a model vozu/)
    assert.doesNotMatch(mail.notifyHtml, /Značka a model vozu/)
    assert.doesNotMatch(mail.notifyHtml, /should-not-appear/)
    assert.doesNotMatch(mail.clientText, /Značka a model vozu/)
    assert.match(mail.notifyText, /Požadovaná služba: Zpětný leasing/)
    assert.match(mail.notifyHtml, /POŽADOVANÁ ČÁSTKA/)
    assert.match(mail.notifySubject, /Jan Novák – Nová poptávka/)
  }
})

test("callback e-mails stay phone-only", () => {
  const mail = build({
    source: "popup",
    pagePath: "/kontakty",
    assetType: "Automobil",
    serviceType: "Peníze ihned a jezděte dál",
    vehicleModel: "Renault",
    amount: undefined,
  })
  assert.match(mail.notifyText, /Adresa nemovitosti: ---/)
  assert.match(mail.notifyText, /Požadovaná služba: Není relevantní \(Callback\)/)
  assert.match(mail.notifyText, /Částka: --- Pouze požadavek na zavolání ---/)
  assert.doesNotMatch(mail.notifyHtml, /Značka a model vozu/)
  assert.doesNotMatch(mail.notifyHtml, /Renault/)
  assert.match(mail.notifySubject, /Callback/)
})

test("automobile lead lists structured car fields and hides the property address", () => {
  const mail = build({
    assetType: "Automobil",
    serviceType: "Peníze ihned a jezděte dál",
    propertyAddress: "Tajná 9, Brno",
    vehicleModel: "Renault <script>",
    vehicleYear: "2006",
    vehicleMileage: "230636",
    vehicleVin: "VF1BG4HBE36060791",
    contractDurationMonths: "36",
  })

  assert.doesNotMatch(mail.notifyText, /Adresa nemovitosti/)
  assert.doesNotMatch(mail.notifyHtml, /Adresa nemovitosti/)
  assert.doesNotMatch(mail.notifyText, /Tajná 9/)
  assert.doesNotMatch(mail.notifyHtml, /Tajná 9/)
  assert.doesNotMatch(mail.notifyHtml, /Kód poptávky/)
  assert.doesNotMatch(mail.notifyText, /Kód poptávky/)

  const expected = [
    "Typ zajištění: Automobil",
    "Požadovaná služba: Peníze ihned a jezděte dál",
    "Značka a model vozu: Renault <script>",
    "Rok výroby: 2006",
    "Najeté km: 230636 km",
    "VIN: VF1BG4HBE36060791",
    "Délka smlouvy: 36 měs.",
    "Částka: 50 000,- Kč",
  ]
  let cursor = 0
  for (const line of expected) {
    const at = mail.notifyText.indexOf(line, cursor)
    assert.notEqual(at, -1, line)
    cursor = at + line.length
  }

  assert.match(mail.notifyHtml, /Požadovaná služba:/)
  assert.match(mail.notifyHtml, /Peníze ihned a jezděte dál/)
  assert.match(mail.notifyHtml, /Renault &lt;script&gt;/)
  assert.doesNotMatch(mail.notifyHtml, /Renault <script>/)
  assert.match(mail.notifyHtml, /230636 km/)
  assert.match(mail.notifyHtml, /36 měs\./)
  assert.match(mail.notifyHtml, /POŽADOVANÁ ČÁSTKA/)
  assert.match(mail.notifyHtml, /50 000,- Kč/)
  assert.match(mail.notifySubject, /\[hnedpenize\.cz\] Jan Novák – Nová poptávka/)

  assert.match(mail.clientText, /Typ služby: Peníze ihned a jezděte dál/)
  assert.match(mail.clientText, /Značka a model vozu: Renault <script>/)
  assert.match(mail.clientText, /Délka smlouvy: 36 měs\./)
  assert.match(mail.clientHtml, /Renault &lt;script&gt;/)
  assert.doesNotMatch(mail.clientHtml, /Kód poptávky/)
  assert.equal(mail.clientSubject, "Potvrzení přijetí poptávky – Hnedpenize.cz")
})

test("missing VIN and contract length render as placeholders", () => {
  const mail = build({
    assetType: "Automobil",
    serviceType: "Peníze ihned a jezděte dál",
    vehicleModel: "Citroën C4",
    vehicleYear: "2009",
    vehicleMileage: "118000 km",
    vehicleVin: "   ",
    contractDurationMonths: "",
  })
  assert.match(mail.notifyText, /Najeté km: 118000 km/)
  assert.doesNotMatch(mail.notifyText, /118000 km km/)
  assert.match(mail.notifyText, /VIN: ---/)
  assert.match(mail.notifyText, /Délka smlouvy: ---/)
  assert.match(mail.notifyHtml, />---</)
})

/** Anchor without href: not a click target, and clients skip autolink inside it. */
function contactAnchor(value: string): string {
  return `<a style="color:#333333;text-decoration:none;cursor:text;pointer-events:none;">${value}</a>`
}

test("phones and e-mails are anchors without href, not tel or mailto links", () => {
  const mail = build()
  const hidden = /[\u00AD\u200B\u200C\u200D\u2060\uFEFF]/

  for (const html of [mail.notifyHtml, mail.clientHtml]) {
    assert.doesNotMatch(html, /(?:tel|mailto|sms):/i)
    assert.doesNotMatch(html, /wa\.me|api\.whatsapp\.com/i)
    assert.doesNotMatch(html, /<a\b[^>]*\bhref\s*=/i)
    assert.equal(
      html.includes(
        '<meta name="format-detection" content="telephone=no, email=no, address=no, date=no">',
      ),
      true,
    )
    assert.match(html, /a\[x-apple-data-detectors\]/)
    assert.equal(hidden.test(html), false)
    assert.match(html, /^<!DOCTYPE html>/)

    const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    assert.ok(anchors.length > 0)
    for (const [, attrs, inner] of anchors) {
      assert.equal(
        attrs,
        ' style="color:#333333;text-decoration:none;cursor:text;pointer-events:none;"',
      )
      assert.doesNotMatch(inner, /^\s|\s$/)
      assert.equal(hidden.test(inner), false)
    }
  }

  assert.equal(mail.notifyHtml.includes(contactAnchor("+420 777 111 222")), true)
  assert.equal(mail.notifyHtml.includes(contactAnchor("jan@example.cz")), true)
  assert.equal(mail.clientHtml.includes(contactAnchor("+420 776 722 175")), true)
  assert.equal(mail.clientHtml.includes(contactAnchor("+420 777 400 256")), true)
  assert.equal(mail.clientHtml.includes(contactAnchor("info@hnedpenize.cz")), true)
  assert.equal(
    (mail.clientHtml.match(/<a\b/gi) ?? []).length,
    3,
  )
  assert.equal((mail.notifyHtml.match(/<a\b/gi) ?? []).length, 2)
  assert.match(mail.clientHtml, /text-decoration: underline;/)

  assert.doesNotMatch(mail.notifyText, /(?:tel|mailto|sms):/i)
  assert.doesNotMatch(mail.clientText, /(?:tel|mailto|sms):/i)
  assert.match(mail.notifyText, /Telefon: \+420 777 111 222/)
  assert.match(mail.notifyText, /E-mail: jan@example\.cz/)
  assert.match(mail.clientText, /Telefon: \+420 776 722 175 \/ \+420 777 400 256/)
  assert.match(mail.clientText, /E-mail: info@hnedpenize\.cz/)
  assert.match(mail.notifySubject, /\[hnedpenize\.cz\] Jan Novák – Nová poptávka/)
  assert.equal(mail.clientSubject, "Potvrzení přijetí poptávky – Hnedpenize.cz")

  const callback = build({ source: "cta", email: undefined, name: undefined, amount: undefined })
  assert.match(callback.notifyHtml, />---</)
  assert.equal(callback.notifyHtml.includes(contactAnchor("---")), false)
  assert.equal(callback.notifyHtml.includes(contactAnchor("+420 777 111 222")), true)
  assert.equal((callback.notifyHtml.match(/<a\b/gi) ?? []).length, 1)
  assert.doesNotMatch(callback.notifyHtml, /mailto:|href\s*=/i)
  assert.match(callback.notifySubject, /Callback/)
})

test("contract length that already includes the unit is not doubled", () => {
  const mail = build({
    assetType: "Automobil",
    serviceType: "Peníze ihned a jezděte dál",
    vehicleModel: "Škoda Fabia",
    vehicleYear: "2019",
    vehicleMileage: "10",
    contractDurationMonths: "24 měs.",
  })
  assert.match(mail.notifyText, /Najeté km: 10 km/)
  assert.match(mail.notifyText, /Délka smlouvy: 24 měs\./)
  assert.doesNotMatch(mail.notifyText, /24 měs\. měs\./)
})
