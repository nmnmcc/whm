import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("de");

export const domains: CustomerTexts["domains"] = {
  list: {
    status: "Status",
    expires: "Registriert bis",
    find: "Domain suchen",
  },
  years: (n: Count) => plural(n, { one: `${n.text} Jahr`, other: `${n.text} Jahre` }),
  domain: {
    pending: "Zahlung und Prüfung stehen aus",
    pendingRegistration: "Registrierung läuft, bis zu mehreren Tagen",
    pendingTransfer: "Transfer läuft, bis zu mehreren Tagen",
    grace: "Abgelaufen, noch verlängerbar",
    redemption: "Abgelaufen, Löschung steht bevor; verlängerbar mit Gebühr",
    expired: "Abgelaufen",
    toOrder: "Bestellung",
    toInvoices: "Offene Rechnungen",
    since: "Beginn",
    order: "Bestellung",
  },
  renewal: {
    title: "Verlängerung",
    isOn: (day: string, years: string, amount: string) => `${day}: ${amount} für ${years}`,
    premium: "Premium-Name, jährlich zu eigenem Preis",
    isOff: "Aus",
    from: (day) => `Verlängerbar ab ${day}`,
    turnOn: "Automatisch verlängern",
    turnOff: "Automatische Verlängerung beenden",
    question: (name: string) => `${name} auslaufen lassen`,
    consequence: "Websites und E-Mails enden mit dem Ablauf; der Name wird frei",
  },
  renewals: {
    term: "Laufzeit",
    until: (day) => `Bis ${day}`,
    withFee: (fee) => `Einschließlich ${fee} Gebühr nach Ablauf`,
  },
  extras: {
    title: "Zusatzleistungen",
    extra: "Zusatzleistung",
    available: "Erhältlich",
    yearly: "Preis pro Jahr",
    dueNow: "Jetzt zu zahlen",
    endsOn: (day) => `Endet am ${day}`,
    question: (name) => `${name} hinzufügen`,
    consequence: (amount) => `Rechnung über ${amount}; aktiv nach der Zahlung`,
    free: "Sofort aktiv, nichts zu zahlen",
    end: "Kündigen",
    endQuestion: (name) => `${name} kündigen`,
    endConsequence: {
      idProtection: "Name und Adresse werden öffentlich",
      records: "Einträge bleiben, sind aber nicht mehr änderbar",
      forwards: "Weiterleitung endet",
    },
  },
  nameservers: {
    title: "Nameserver",
    change: "Nameserver bearbeiten",
    unknown: "Unbekannt",
    ours: "Standard verwenden",
    names: "Hostnamen",
    hint: "Einer pro Zeile, mindestens zwei",
  },
  moving: {
    title: "Wechsel zu einem anderen Anbieter",
    locked: "Gesperrt",
    unlocked: "Nicht gesperrt",
    lock: "Sperren",
    unlock: "Sperre aufheben",
    unlockQuestion: (name: string) => `${name} entsperren`,
    unlockConsequence: "Mit dem Transfercode übertragbar",
    code: "Transfercode",
    showCode: "Anzeigen",
    mailed: (email: string) => `Versand durch den Registrar an ${email}`,
  },
  registrant: {
    title: "Inhaberdaten",
  },
  registry: {
    unknown: "Registrar antwortet nicht; angezeigt werden eigene Daten",
  },
};
