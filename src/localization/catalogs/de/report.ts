import type { Messages } from "../../Messages.ts";
import { pluralOf } from "../../Plural.ts";

const plural = pluralOf("de");

export const report: Messages["report"] = {
  report: {
    forecast: {
      title: "Erwartete Verlängerungen",
      about:
        "Was aktive Dienste, Zusatzleistungen und Domains, die sich verlängern, in den nächsten zwölf Monaten einbringen, nach dem Monat ihrer Fälligkeit, wie vereinbart und abzüglich der Rabatte von Kundengruppen. Dienste, deren Kündigung beantragt ist, sind nicht enthalten.",
    },
    year_on_year: {
      title: "Vergleich mit dem Vorjahr",
      about:
        "Nettoeinnahmen, neue Kundenkonten und Bestellungen jedes Monats neben demselben Monat ein Jahr zuvor. Kundenkonten und ihre Bestellungen zählen in der Währung des Kunden.",
    },
    countries: {
      title: "Kundenkonten nach Land",
      about:
        "Nicht geschlossene Kundenkonten nach dem Land ihrer Adresse: wie viele davon einen aktiven Dienst haben und wie viele aktive Dienste es gibt. Zusatzleistungen zählen nicht mit.",
    },
    origins: {
      title: "Woher die Kundschaft kommt",
      about:
        "Kundenkonten, die im Zeitraum eröffnet wurden, nach Monat und nach der Antwort auf das Zusatzfeld, das fragt, wie man Sie gefunden hat. Konten ohne Antwort werden als solche gezählt. Solange kein Feld danach fragt, bleibt der Bericht leer.",
    },
    lifetimes: {
      title: "Laufzeit von Diensten",
      about:
        "Wie viele Dienste, Zusatzleistungen und Domains noch laufen und wie viele beendet sind, nach Produkt oder Domainendung und Abrechnungszeitraum, und wie viele Monate die beendeten liefen, im Durchschnitt und im Median: von ihrer Registrierung bis zu dem Tag, an dem sie endeten. Was nie lief, etwa aus einer stornierten Bestellung, ist nicht enthalten.",
    },
    daily: {
      title: "Arbeit nach Tagen",
      about:
        "Aufgegebene und angenommene Bestellungen, ausgestellte und bezahlte Rechnungen, eröffnete und beantwortete Anfragen sowie Kündigungsanträge an jedem Tag.",
    },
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
    domain_notices: {
      title: "Ablaufhinweise",
      about:
        "Wer wann darüber benachrichtigt wurde, dass eine Domain abläuft oder abgelaufen ist, als Nachweis für Registries. Tage vor dem Ablauf sind negativ.",
    },
    hosted_domains: {
      title: "Gehostete Domains",
      about:
        "Wohin die Namen gehosteter Domains bei der letzten Prüfung führten und welche Zertifikate ihre Websites zeigten – die, die Aufmerksamkeit brauchen, zuerst.",
    },
    servers: {
      title: "Serverauslastung",
      about:
        "Wie viele Dienste auf jedem Server laufen und was sie im Monat einbringen und der Server kostet, in Ihrer Währung.",
    },
    usage: {
      title: "Vollste Konten",
      about:
        "Was jeder laufende Dienst verbraucht hat, als sein Panel zuletzt gefragt wurde, in der vergangenen Woche. Größen in Megabyte, Anteile an den Limits.",
    },
    support: {
      title: "Support nach Abteilung",
      about: "Im Zeitraum eröffnete Anfragen und wie schnell und wie gut sie beantwortet wurden.",
    },
    tags: {
      title: "Anfragen nach Schlagwort",
      about: "Im Zeitraum eröffnete Anfragen nach den Schlagwörtern, die sie heute haben.",
    },
    scores: {
      title: "Meinungen zum Team",
      about: "Wie gut die Hilfe jedes Teammitglieds war, nach den Angaben der Kundschaft zu geschlossenen Anfragen.",
    },
    opinions: { title: "Meinungen zu Anfragen", about: "Was die Kundschaft zu geschlossenen Anfragen gesagt hat." },
    answers: {
      title: "Antworten pro Teammitglied",
      about:
        "Was jedes Teammitglied der Kundschaft in jedem Monat geantwortet hat, und in wie vielen Anfragen. Interne Notizen zählen nicht.",
    },
    low_scores: {
      title: "Schlechte Bewertungen",
      about:
        "Bewertungen von eins oder zwei nach dem Schließen einer Anfrage, mit der letzten Antwort des bewerteten Teammitglieds.",
    },
    suspended: {
      title: "Gesperrte Dienste",
      about: "Dienste, die jetzt gesperrt sind, mit dem Grund, die am längsten gesperrten zuerst.",
    },
    credit_given: {
      title: "Gutgeschriebenes Guthaben",
      about:
        "Was an jedem Tag dem Guthaben von Konten zugeflossen ist, und warum. Was davon verwendet wurde, ist nicht enthalten.",
    },
    projects: {
      title: "Projekte",
      about: "Im Zeitraum begonnene Projekte, wie weit sie sind und wie lange daran gearbeitet wurde.",
    },
    project_time: {
      title: "Arbeitszeit",
      about:
        "Im Zeitraum an Projekten geleistete Arbeitszeit, nach Person und Projekt, und wie viel davon abgerechnet wurde.",
    },
    project_money: {
      title: "Einnahmen aus Projekten",
      about:
        "Was die Kundschaft im Zeitraum für Arbeitszeit an Projekten bezahlt hat, abzüglich der Rechnungskorrekturen.",
    },
  },
  column: {
    renewals: "Verlängerungen",
    expected: "Erwartet",
    netYearBefore: "Netto im Vorjahr",
    newCustomersYearBefore: "Neue Kundenkonten im Vorjahr",
    ordersYearBefore: "Bestellungen im Vorjahr",
    customers: "Kundenkonten",
    live: "Laufen noch",
    ended: "Beendet",
    averageMonths: "Monate im Durchschnitt",
    medianMonths: "Monate im Median",
    services: "Aktive Dienste",
    origin: "Herkunft",
    newOrders: "Aufgegebene Bestellungen",
    acceptedOrders: "Angenommene Bestellungen",
    invoicesIssued: "Ausgestellte Rechnungen",
    invoicesPaid: "Bezahlte Rechnungen",
    ticketsOpened: "Eröffnete Anfragen",
    ticketsAnswered: "Beantwortete Anfragen",
    cancellations: "Kündigungsanträge",
    administrator: "Teammitglied",
    opinions: "Meinungen",
    givenOn: "Abgegeben am",
    comment: "Kommentar",
    since: "Seit",
    answers: "Antworten",
    score: "Bewertung",
    answer: "Letzte Antwort",
    ticket: "Anfrage",
    tag: "Schlagwort",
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
    daysFromExpiry: "Tage ab Ablauf",
    recipient: "Empfänger",
    sentOn: "Gesendet am",
    autoRenew: "Verlängert sich automatisch",
    server: "Server",
    module: "Modul",
    suspended: "Gesperrt",
    pending: "Ausstehend",
    limit: "Obergrenze",
    income: "Einnahmen pro Monat",
    cost: "Kosten pro Monat",
    margin: "Marge pro Monat",
    disk: "Speicher (MB)",
    diskShare: "Vom Speicherlimit",
    traffic: "Datenverkehr (MB)",
    trafficShare: "Vom Traffic-Limit",
    department: "Abteilung",
    tickets: "Anfragen",
    stillOpen: "Noch offen",
    project: "Projekt",
    responsible: "Verantwortlich",
    createdOn: "Begonnen am",
    isDone: "Erledigt",
    tasks: "Aufgaben",
    tasksDone: "Erledigte Aufgaben",
    hours: "Stunden",
    billedHours: "Abgerechnete Stunden",
    firstReplyHours: "Zeit bis zur ersten Antwort (Median, Stunden)",
    rating: "Durchschnittliche Bewertung",
    company: "Firma",
    phone: "Telefon",
    language: "Sprache",
    group: "Kundengruppe",
    status: "Status",
    marketing: "Möchte Neuigkeiten und Angebote",
    registeredOn: "Registriert am",
    lastSignIn: "Letzte Anmeldung",
    nextDue: "Nächste Fälligkeit",
    quantity: "Menge",
    endsOn: "Endet am",
    recurring: "Wiederkehrender Betrag",
    number: "Nummer",
    issuedOn: "Ausgestellt am",
    dueOn: "Fällig am",
    paidOn: "Bezahlt am",
    proforma: "Proformarechnung",
    past: "Aus einem früheren System",
    adjusted: "Rechnungskorrekturen und Nachbelastungen",
    subtotal: "Zwischensumme",
    taxes: "Steuern",
    total: "Gesamtbetrag",
    paid: "Bezahlt",
    balance: "Noch zu zahlen",
    cycle: "Abrechnungszeitraum",
    day: "Datum",
    invoice: "Rechnung",
    reference: "Referenz",
    amount: "Betrag",
    fee: "Gebühr",
    description: "Buchungstext",
    document: "Beleg",
    debitAccount: "Sollkonto",
    creditAccount: "Habenkonto",
    leading: "Führt zu",
    addresses: "Adressen",
    certificate: "Zertifikat",
    issuer: "Ausgestellt von",
    validUntil: "Gültig bis",
    checkedOn: "Geprüft am",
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
  unanswered: "Keine Antwort",
  everyYears: (years) => plural(years, { one: "Jährlich", other: `Alle ${years.text} Jahre` }),
  perCurrency: "Beträge sind nach Währung aufgeführt und werden nicht über Währungen hinweg addiert.",
  converted: "Summe, umgerechnet zu Ihren Wechselkursen",
};
