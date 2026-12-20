import type { Messages } from "../../Messages.ts";

export const report: Messages["report"] = {
  report: {
    income: {
      title: "Einnahmen nach Monat",
      about: "Eingegangene Zahlungen, Erstattungen und Gebühren der Zahlungsanbieter.",
    },
    gateways: {
      title: "Einnahmen nach Zahlungsart",
      about: "Eingegangene Zahlungen, Erstattungen und Gebühren für jede Zahlungsart.",
    },
    products: {
      title: "Verkäufe nach Produkt",
      about:
        "Im Zeitraum bestellte Dienste und was für Dienste des Produkts einschließlich Zusatzleistungen und Upgrades bezahlt wurde. Steuern, die zum Preis hinzukommen, sind nicht enthalten.",
    },
    recurring: {
      title: "Monatlich wiederkehrender Umsatz",
      about:
        "Was aktive Dienste, Zusatzleistungen und Domains pro Monat einbringen, unabhängig vom Abrechnungszeitraum.",
    },
    taxes: {
      title: "Steuern",
      about:
        "Steuern auf Bezahltes, nach dem Tag der Zahlung. Was eine bezahlte Rechnung korrigiert, zählt an seinem eigenen Tag.",
    },
    tax_by_country: {
      title: "Steuern nach Land",
      about:
        "Steuern auf Rechnungen, die im Zeitraum bezahlt wurden, nach Land und Steuersatz, wie sie die einzige Anlaufstelle (OSS) der Europäischen Union verlangt. Die Umkehrung der Steuerschuld hat einen eigenen Bericht. Was eine bezahlte Rechnung korrigiert, zählt an seinem eigenen Tag.",
    },
    reverse_charge: {
      title: "Umkehrung der Steuerschuld",
      about:
        "Was Unternehmen in anderen Ländern im Zeitraum bezahlt haben und selbst versteuern, nach USt-IdNr., wie es die Zusammenfassende Meldung verlangt. Was eine bezahlte Rechnung korrigiert, zählt an seinem eigenen Tag.",
    },
    aging: {
      title: "Unbezahlte Rechnungen",
      about: "Was noch zu zahlen ist, danach geordnet, wie lange es überfällig ist.",
    },
    customers: {
      title: "Neue Kundenkonten und Bestellungen",
      about:
        "Wie viele Konten eröffnet wurden, wie viele davon heute einen aktiven Dienst haben und wie viele Bestellungen eingingen.",
    },
    top_customers: {
      title: "Umsatzstärkste Kundenkonten",
      about:
        "Die 100 Konten mit den höchsten Zahlungen. Beträge in verschiedenen Währungen werden zu Ihren Wechselkursen verglichen.",
    },
    credit: { title: "Guthaben", about: "Geld, das Sie für Ihre Kundschaft verwahren, bis es verbraucht ist." },
    promotions: { title: "Aktionen", about: "Bestellungen mit einem Aktionscode." },
    affiliates: {
      title: "Partnerprogramm",
      about: "Wen Ihre Partnerinnen und Partner vermittelt und was sie damit verdient haben.",
    },
    cancellations: { title: "Kündigungen", about: "Welche Dienste gekündigt wurden und warum." },
    domains: { title: "Ablaufende Domains", about: "Domains, die innerhalb von 60 Tagen ablaufen." },
    servers: { title: "Serverauslastung", about: "Wie viele Dienste auf jedem Server laufen." },
    support: {
      title: "Support nach Abteilung",
      about: "Im Zeitraum eröffnete Anfragen und wie schnell und wie gut sie beantwortet wurden.",
    },
  },
  column: {
    month: "Monat",
    currency: "Währung",
    payments: "Zahlungen",
    received: "Eingenommen",
    refunded: "Erstattet",
    fees: "Gebühren",
    net: "Netto",
    gateway: "Zahlungsart",
    product: "Produkt",
    sold: "Verkauft",
    stillActive: "Noch aktiv",
    firstAmounts: "Erste Beträge",
    invoiced: "Berechnet und bezahlt",
    source: "Art",
    active: "Aktiv",
    monthly: "Pro Monat",
    tax: "Steuer",
    country: "Land",
    vatNumber: "USt-IdNr.",
    rate: "Steuersatz",
    invoices: "Rechnungen",
    base: "Bemessungsgrundlage",
    charged: "Steuerbetrag",
    age: "Überfällig",
    outstanding: "Offener Betrag",
    newCustomers: "Neue Kundenkonten",
    withService: "Mit aktivem Dienst",
    orders: "Bestellungen",
    customer: "Kundenname",
    email: "E-Mail",
    credit: "Guthaben",
    code: "Code",
    ordered: "Wert der Bestellungen",
    visitors: "Besuche",
    referrals: "Vermittlungen",
    earned: "Verdient",
    paidOut: "Ausgezahlt",
    requestedOn: "Beantragt am",
    domain: "Domain",
    ending: "Wirksam",
    reason: "Grund",
    registrar: "Registrar",
    expiresOn: "Läuft ab am",
    autoRenew: "Verlängert sich automatisch",
    server: "Server",
    module: "Modul",
    suspended: "Gesperrt",
    pending: "Ausstehend",
    limit: "Obergrenze",
    department: "Abteilung",
    tickets: "Anfragen",
    stillOpen: "Noch offen",
    firstReplyHours: "Zeit bis zur ersten Antwort (Median, Stunden)",
    rating: "Durchschnittliche Bewertung",
  },
  age: {
    not_due: "Nicht fällig",
    up_to_30: "1–30 Tage",
    up_to_60: "31–60 Tage",
    up_to_90: "61–90 Tage",
    over_90: "Über 90 Tage",
  },
  source: { product: "Produkt", addon: "Zusatzleistung", domain: "Domain" },
  answer: { yes: "Ja", no: "Nein" },
  perCurrency: "Beträge sind nach Währung aufgeführt und werden nicht über Währungen hinweg addiert.",
  converted: "Summe, umgerechnet zu Ihren Wechselkursen",
};
