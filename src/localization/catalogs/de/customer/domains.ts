import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("de");

export const domains: CustomerTexts["domains"] = {
  list: {
    domain: "Domain",
    status: "Status",
    expires: "Registriert bis",
    renewal: "Verlängerung",
    automatic: "Automatisch",
    ends: "Läuft aus",
    price: "Preis",
    find: "Domain finden",
    empty: "Sie haben noch keine Domains.",
    all: "Alle ankreuzen",
    renew: "In den Warenkorb legen",
    renewed: "Die angekreuzten Domains, die sich heute verlängern lassen, liegen in Ihrem Warenkorb.",
    unrenewable: (names: string) => `Heute nicht verlängerbar: ${names}`,
  },
  years: (n: Count) => plural(n, { one: `${n.text} Jahr`, other: `${n.text} Jahre` }),
  domain: {
    pending:
      "Diese Domain ist noch nicht registriert. Wir erledigen das, sobald die Bestellung bezahlt und geprüft ist.",
    pendingRegistration: "Die Vergabestelle bearbeitet die Registrierung. Das kann mehrere Tage dauern.",
    pendingTransfer: "Der Transfer zu uns läuft. Das kann mehrere Tage dauern.",
    grace: "Diese Domain ist abgelaufen, lässt sich aber noch verlängern. Tun Sie das bald, um sie zu behalten.",
    redemption:
      "Diese Domain ist abgelaufen, und die Registrierungsstelle löscht sie bald. Sie lässt sich noch zurückholen; dafür fällt neben der Verlängerung eine Gebühr an.",
    expired: "Diese Domain ist abgelaufen. Schreiben Sie uns, wenn Sie sie zurückhaben möchten.",
    toOrder: "Zur Bestellung",
    toInvoices: "Offene Rechnungen anzeigen",
    since: "Bei uns seit",
    order: "Bestellung",
  },
  renewal: {
    title: "Verlängerung",
    isOn: (day: string, years: string, amount: string) =>
      `Die Domain wird automatisch verlängert: ${amount} für ${years}, fällig am ${day}.`,
    premium:
      "Für diesen Namen verlangt die Registrierungsstelle mehr als für andere. Er wird Jahr für Jahr zu einem eigenen Preis verlängert.",
    isOff: "Die Domain wird nicht verlängert. Nach Ablauf können andere sie registrieren.",
    from: (day) => `Selbst verlängern können Sie sie ab ${day}.`,
    turnOn: "Automatisch verlängern",
    turnOff: "Nicht verlängern",
    question: (name: string) => `${name} auslaufen lassen?`,
    consequence:
      "Nach Ablauf funktionieren Websites und E-Mails unter diesem Namen nicht mehr, und andere können ihn registrieren.",
  },
  renewals: {
    now: "Jetzt verlängern",
    hint: "Bezahlen Sie Ihre Domains im Voraus: für so viele Jahre, wie Sie möchten, und zu den heutigen Preisen. Zusatzleistungen werden mit verlängert.",
    term: "Laufzeit",
    none: "Sie haben keine Domains, die sich verlängern lassen.",
    until: (day) => `Verlängerung bis ${day}`,
    from: (day) => `Möglich ab ${day}`,
    withFee: (fee) => `Darin ist eine Gebühr von ${fee} enthalten, weil die Domain abgelaufen ist.`,
    more: "Das sind die Domains, die zuerst ablaufen. Die übrigen finden Sie über ihren Namen.",
  },
  extras: {
    title: "Zusatzleistungen",
    extra: "Zusatzleistung",
    available: "Für diese Domain verfügbar",
    yearly: "Preis pro Jahr",
    dueNow: "Jetzt zu zahlen",
    endsOn: (day) => `Endet am ${day}`,
    question: (name) => `„${name}“ hinzufügen?`,
    consequence: (amount) =>
      `Sie erhalten eine Rechnung über ${amount}. Sobald sie bezahlt ist, wird die Leistung eingeschaltet.`,
    free: "Die Leistung wird sofort eingeschaltet, und Sie zahlen jetzt nichts.",
    end: "Kündigen",
    endQuestion: (name) => `„${name}“ kündigen?`,
    endConsequence: {
      idProtection: "Dann sind Ihr Name und Ihre Adresse im öffentlichen Verzeichnis zu sehen.",
      records: "Die Einträge bleiben, wie sie sind, aber Sie können sie nicht mehr ändern.",
      forwards: "E-Mails an die Adressen dieser Domain werden dann nicht mehr weitergeleitet.",
    },
  },
  nameservers: {
    title: "Nameserver",
    change: "Nameserver ändern",
    unknown: "Sie sind uns nicht bekannt.",
    ours: "Unsere Nameserver eintragen",
    names: "Hostnamen, einer pro Zeile",
    hint: "Mindestens zwei. Es kann einen Tag dauern, bis eine Änderung überall ankommt.",
  },
  moving: {
    title: "Transfer zu einem anderen Anbieter",
    locked: "Die Domain ist gesperrt, damit niemand sie wegnehmen kann. Heben Sie die Sperre vor einem Transfer auf.",
    unlocked: "Die Domain ist nicht gesperrt. Wer den Transfercode hat, kann sie mitnehmen.",
    lock: "Sperren",
    unlock: "Sperre aufheben",
    unlockQuestion: (name: string) => `Sperre von ${name} aufheben?`,
    unlockConsequence:
      "Wer den Transfercode hat, kann die Domain dann mitnehmen. Sperren Sie sie wieder, wenn Sie bleiben.",
    code: "Transfercode",
    codeHint: "Der neue Anbieter fragt danach. Geben Sie ihn sonst niemandem.",
    showCode: "Transfercode anzeigen",
    mailed: (email: string) => `Der Registrar schickt den Code an ${email}.`,
  },
  registrant: {
    title: "Inhaberdaten",
    hint: "Unter diesen Daten ist die Domain registriert. Schreiben Sie uns, um sie zu ändern.",
  },
  registry: {
    unknown: "Der Registrar antwortet im Moment nicht. Sie sehen hier unsere eigenen Daten.",
  },
};
