import type { RecordKind } from "#domain/Activity";

import type { Messages } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("de");
const years = (n: Count) => plural(n, { one: `${n.text} Jahr`, other: `${n.text} Jahre` });

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Rechnung ${number} – ${company}`,
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
  option: (name, choice) => `${name}: ${choice}`,
  setupFee: (name) => `${name} – Einrichtungsgebühr`,
  promotion: (code, name) => `Aktion ${code} – ${name}`,
  registration: (domain, n) => `Registrierung von ${domain} für ${years(n)}`,
  transfer: (domain, n) => `Transfer von ${domain}, verlängert um ${years(n)}`,
  renewal: (domain, n) => `Verlängerung von ${domain} um ${years(n)}`,
  change: (from, to) => `Wechsel von ${from} zu ${to}`,
  changedOptions: (name) => `Geänderte Optionen von ${name}`,
  quote: (number, subject) => `Angebot ${number}: ${subject}`,
  times: (count, what) => `${count} × ${what}`,
  lateFee: "Gebühr für verspätete Zahlung",
  late: {
    grace: (domain) => `Gebühr für die verspätete Verlängerung von ${domain}`,
    redemption: (domain) => `Gebühr für die Wiederherstellung von ${domain}`,
  },
  funds: "Kontoguthaben",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Zahlung überfällig",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Verrechnet mit Rechnung ${number}`,
  Overpaid: ({ invoice: number }) => `Überzahlung der Rechnung ${number}`,
  FundsAdded: ({ invoice: number }) => `Aufgeladen mit Rechnung ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Rückbuchung aus stornierter Rechnung ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Rückbuchung aus verringerter Rechnung ${number}`,
  PaymentCredited: ({ payment }) => `Gutschrift der Zahlung ${payment}`,
  RefundTaken: ({ refund }) => `Ausgezahlt mit Erstattung ${refund}`,
  WrittenOff: ({ refund }) => `Ausgebucht: Erstattung ${refund} enthielt bereits verbrauchtes Guthaben`,
  Downgraded: ({ service }) => `Nicht genutzte Laufzeit von ${service}`,
  Commission: () => "Partnerprovision",
  Adjusted: ({ note }) => note,
});

const records: Readonly<Record<RecordKind, string>> = {
  addon: "Zusatzleistung",
  admin: "Administrationskonto",
  affiliate: "Partnerkonto",
  announcement: "Ankündigung",
  apiKey: "API-Schlüssel",
  article: "Artikel",
  authority: "Steuerbehörde",
  cannedReply: "Textbaustein",
  category: "Kategorie",
  contact: "Kontakt",
  currency: "Währung",
  customer: "Kundenkonto",
  customerGroup: "Kundengruppe",
  department: "Abteilung",
  extensionCategory: "Kategorie von Endungen",
  gateway: "Zahlungsart",
  mailAccount: "E-Mail-Konto",
  mailFilter: "E-Mail-Filter",
  networkIssue: "Netzwerkmeldung",
  optionGroup: "Optionsgruppe",
  product: "Produkt",
  productGroup: "Produktgruppe",
  promotion: "Aktion",
  quote: "Angebot",
  registrar: "Registrar",
  role: "Rolle",
  server: "Server",
  settings: "Einstellungen",
  taxRule: "Steuerregel",
  template: "E-Mail-Vorlage",
  tld: "Domainendung",
};

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Rechnungsentwurf über ${format.money(total)} angelegt`,
  DraftEdited: () => "Rechnungsentwurf bearbeitet",
  DraftCancelled: () => "Rechnungsentwurf storniert",
  InvoiceCreated: ({ invoice: number, total }) => `Rechnung ${number} über ${format.money(total)} erstellt`,
  InvoiceIssued: ({ invoice: number }) => `Rechnung ${number} ausgestellt`,
  InvoiceEdited: ({ invoice: number }) => `Rechnung ${number} bearbeitet`,
  InvoiceReduced: ({ invoice: number }) => `Posten aus Rechnung ${number} entfernt`,
  InvoiceCancelled: ({ invoice: number }) => `Rechnung ${number} storniert`,
  InvoiceWaived: ({ invoice: number }) => `Rechnung ${number} erlassen; der Zeitraum ist kostenfrei`,
  InvoicePaid: ({ invoice: number }) => `Rechnung ${number} bezahlt`,
  LateFeeAdded: ({ invoice: number, fee }) =>
    `Verspätungsgebühr von ${format.money(fee)} auf Rechnung ${number} gesetzt`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `${format.money(amount)} für Rechnung ${number} über ${gateway} erhalten (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} der Zahlung ${reference} für Rechnung ${number} erstattet`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} der Zahlung ${reference} für Rechnung ${number} in Guthaben umgewandelt`,
  ChargeFailed: ({ invoice: number, gateway, reason }) =>
    `Einzug der Rechnung ${number} über ${gateway} fehlgeschlagen: ${reason}`,
  CreditAdjusted: ({ amount, note }) => `Guthaben um ${format.money(amount)} geändert: ${note}`,
  PayMethodKept: ({ label }) => `Zahlungsmittel ${label} gespeichert`,
  PayMethodPreferred: ({ label }) => `Zahlungsmittel ${label} für automatische Zahlungen gewählt`,
  PayMethodRemoved: ({ label }) => `Zahlungsmittel ${label} entfernt`,
  OrderPlaced: ({ order }) => `Bestellung ${order} aufgegeben`,
  OrderAccepted: ({ order }) => `Bestellung ${order} angenommen`,
  OrderCancelled: ({ order }) => `Bestellung ${order} storniert`,
  OrderMarkedFraud: ({ order }) => `Bestellung ${order} als Betrug markiert`,
  ServiceEdited: ({ service }) => `Dienst ${service} bearbeitet`,
  ServicePasswordShown: ({ service }) => `Passwort des Dienstes ${service} angezeigt`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Dienst ${service} eingerichtet`,
      suspend: `Dienst ${service} gesperrt`,
      unsuspend: `Sperre des Dienstes ${service} aufgehoben`,
      terminate: `Dienst ${service} gelöscht`,
      change: `Tarif des Dienstes ${service} im Panel geändert`,
      password: `Passwort des Dienstes ${service} geändert`,
      login: `Im Panel des Dienstes ${service} angemeldet`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Sofortige Kündigung des Dienstes ${service} beantragt`,
      end_of_period: `Kündigung des Dienstes ${service} zum Ende der Laufzeit beantragt`,
    })[kind],
  CancellationDismissed: ({ service }) => `Kündigung des Dienstes ${service} zurückgenommen`,
  UpgradeApplied: ({ service }) => `Tarif des Dienstes ${service} geändert`,
  AddonOrdered: ({ service, addon }) => `Zusatzleistung ${addon} für Dienst ${service} bestellt`,
  DomainEdited: ({ domain }) => `Domain ${format.host(domain)} bearbeitet`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `Domain ${format.host(domain)} registriert`,
      transfer: `Transfer der Domain ${format.host(domain)} begonnen`,
      renew: `Domain ${format.host(domain)} verlängert`,
      sync: `Domain ${format.host(domain)} mit dem Registrar abgeglichen`,
      nameservers: `Nameserver der Domain ${format.host(domain)} geändert`,
      lock: `Domain ${format.host(domain)} gegen Transfer gesperrt`,
      unlock: `Transfersperre der Domain ${format.host(domain)} aufgehoben`,
      authCode: `Transfercode der Domain ${format.host(domain)} abgerufen`,
      contacts: `Kontakte der Domain ${format.host(domain)} geändert`,
      verification: `Inhaber der Domain ${format.host(domain)} um Bestätigung der E-Mail-Adresse gebeten`,
      records: `DNS-Einträge der Domain ${format.host(domain)} geändert`,
      forwards: `E-Mail-Weiterleitung der Domain ${format.host(domain)} geändert`,
      idProtection: `Inhaberschutz der Domain ${format.host(domain)} gesetzt`,
      hosts: `Nameserver unterhalb der Domain ${format.host(domain)} geändert`,
      release: `Domain ${format.host(domain)} an einen anderen Registrar übergeben`,
      removal: `Domain ${format.host(domain)} löschen lassen`,
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    `Automatische Verlängerung der Domain ${format.host(domain)} ${on ? "eingeschaltet" : "ausgeschaltet"}`,
  DomainExtraOrdered: ({ domain, extra }) =>
    `${vocabulary.domainExtra[extra]} für die Domain ${format.host(domain)} bestellt`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `${vocabulary.domainExtra[extra]} der Domain ${format.host(domain)} endet am ${format.day(endsOn)}`,
  AffiliateJoined: () => "Am Partnerprogramm teilgenommen",
  CommissionPaid: ({ amount }) => `${format.money(amount)} Provision als Guthaben ausgezahlt`,
  CommissionApproved: ({ amount }) => `${format.money(amount)} Provision freigegeben`,
  CommissionReversed: ({ amount }) => `${format.money(amount)} Provision zurückgenommen`,
  CommissionSettled: ({ amount, reference }) =>
    `Auszahlung von ${format.money(amount)} Provision vermerkt (${reference})`,
  QuoteDelivered: ({ quote }) => `Angebot ${quote} versandt`,
  QuoteAccepted: ({ quote, invoice: number }) => `Angebot ${quote} angenommen, Rechnung ${number}`,
  QuoteDeclined: ({ quote }) => `Angebot ${quote} abgelehnt`,
  MessageSent: ({ subject, customers }) =>
    `Nachricht „${subject}“ an ${plural(format.count(customers), {
      one: `${format.number(customers)} Kundenkonto`,
      other: `${format.number(customers)} Kundenkonten`,
    })} gesendet`,
  TicketOpened: ({ ticket }) => `Anfrage ${ticket} eröffnet`,
  TicketReplied: ({ ticket }) => `Anfrage ${ticket} beantwortet`,
  TicketNoted: ({ ticket }) => `Interne Notiz zu Anfrage ${ticket} hinzugefügt`,
  TicketMailAdmitted: ({ sender, ticket }) => `E-Mail von ${sender} in die Anfrage ${ticket} aufgenommen`,
  TicketMailDismissed: ({ sender, ticket }) => `E-Mail von ${sender} in der Anfrage ${ticket} verworfen`,
  TicketEdited: ({ ticket }) => `Anfrage ${ticket} bearbeitet`,
  TicketClosed: ({ ticket }) => `Anfrage ${ticket} geschlossen`,
  AccountCreated: () => "Konto angelegt",
  AccountClosed: () => "Konto geschlossen",
  ProfileChanged: () => "Kontodaten geändert",
  EmailChanged: ({ email }) => `E-Mail-Adresse in ${email} geändert`,
  EmailVerified: () => "E-Mail-Adresse bestätigt",
  TaxIdConfirmed: ({ taxId }) => `Steuerbehörde hat die Nummer ${taxId} bestätigt`,
  TaxIdUnknown: ({ taxId }) => `Steuerbehörde kennt die Nummer ${taxId} nicht`,
  PasswordChanged: () => "Passwort geändert",
  PasswordResetRequested: () => "Zurücksetzen des Passworts angefordert",
  TotpEnabled: () => "Anmeldung in zwei Schritten eingeschaltet",
  TotpDisabled: () => "Anmeldung in zwei Schritten ausgeschaltet",
  SignedIn: () => "Angemeldet",
  SignInFailed: () => "Anmeldung fehlgeschlagen",
  ActingBegun: () => "Handeln im Namen des Kunden begonnen",
  RecordSaved: ({ record, name }) => `${records[record]} „${name}“ gespeichert`,
  RecordDeleted: ({ record, name }) => `${records[record]} „${name}“ gelöscht`,
  RecordsArranged: ({ record }) => `Reihenfolge geändert: ${records[record]}`,
  PricesAdopted: ({ registrar, extensions }) =>
    `Preise von ${plural(format.count(extensions), { one: `${format.number(extensions)} Endung`, other: `${format.number(extensions)} Endungen` })} von ${registrar} übernommen`,
  ExtensionsChanged: ({ extensions }) =>
    `${plural(format.count(extensions), { one: `${format.number(extensions)} Domainendung`, other: `${format.number(extensions)} Domainendungen` })} auf einmal geändert`,
  UnionRulesAdded: ({ rules }) =>
    `${plural(format.count(rules), { one: `${format.number(rules)} Steuerregel`, other: `${format.number(rules)} Steuerregeln` })} für die Europäische Union angelegt`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Steuersatz für ${format.country(country)} von ${format.rate(before)} auf ${format.rate(rate)} geändert`,
  JobRetried: ({ task, subject }) => `Fehlgeschlagene Aufgabe erneut gestartet: ${vocabulary.task[task]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Fehlgeschlagene Aufgabe verworfen: ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: () => "Tägliche Arbeiten von Hand gestartet",
  DailyWorkDone: ({ failures }) =>
    failures === 0
      ? "Tägliche Arbeiten abgeschlossen"
      : `Tägliche Arbeiten mit ${format.number(failures)} Fehlern abgeschlossen`,
  HostedLooksOrdered: ({ services }) =>
    `Erneute Prüfung ${plural(format.count(services), { one: `der Domain von ${format.number(services)} Hosting-Dienst`, other: `der Domains von ${format.number(services)} Hosting-Diensten` })} angestoßen`,
});

export const installation: Messages["installation"] = {
  full: "Voller Zugriff",
  support: "Support",
  billing: "Buchhaltung",
};
