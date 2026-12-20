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
  block: "gesperrtes Netz",
  mail_domain: "abgelehnte E-Mail-Domain",
  identity_provider: "Dienst zur Anmeldung",
  captcha: "Schutz vor Bots",
  application: "Anwendung",
  authority: "Steuerbehörde",
  cannedReply: "Textbaustein",
  category: "Kategorie",
  contact: "Kontakt",
  currency: "Währung",
  customer: "Kundenkonto",
  customerGroup: "Kundengruppe",
  department: "Abteilung",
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
  user: "Person",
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
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    `Automatische Verlängerung der Domain ${format.host(domain)} ${on ? "eingeschaltet" : "ausgeschaltet"}`,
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
  AccountMarked: ({ status }) =>
    ({ active: "Als aktiv gekennzeichnet", inactive: "Als inaktiv gekennzeichnet" })[status],
  AccountEntered: () => "In dieses Konto gewechselt",
  AccountJoined: () => "Einladung zum Konto angenommen",
  AccountLeft: () => "Konto verlassen",
  OwnerChanged: ({ owner }) => `Konto an ${owner} übergeben`,
  ProfileChanged: () => "Kontodaten geändert",
  PayerChanged: ({ payer }) =>
    payer === null
      ? "Lässt Rechnungen wieder auf die Kundin oder den Kunden ausstellen"
      : `Lässt Rechnungen auf ${payer} ausstellen`,
  MailsChosen: () => "Ausgewählt, welche E-Mails ankommen sollen",
  ConsentGiven: ({ words }) =>
    words === null ? "Möchte Neuigkeiten und Angebote" : `Möchte Neuigkeiten und Angebote: „${words}“`,
  ConsentWithdrawn: () => "Möchte keine Neuigkeiten und Angebote mehr",
  EmailChanged: ({ email }) => `E-Mail-Adresse in ${email} geändert`,
  EmailVerified: () => "E-Mail-Adresse bestätigt",
  TaxIdConfirmed: ({ taxId }) => `Steuerbehörde hat die Nummer ${taxId} bestätigt`,
  TaxIdUnknown: ({ taxId }) => `Steuerbehörde kennt die Nummer ${taxId} nicht`,
  PasswordChanged: () => "Passwort geändert",
  PasswordResetRequested: () => "Zurücksetzen des Passworts angefordert",
  TotpEnabled: () => "Authenticator-App eingerichtet",
  TotpDisabled: () => "Authenticator-App entfernt",
  PasskeyAdded: ({ name }) => `Passkey ${name} hinzugefügt`,
  PasskeyRemoved: ({ name }) => `Passkey ${name} entfernt`,
  RecoveryCodesRenewed: () => "Neue Wiederherstellungscodes erzeugt",
  RecoveryCodeUsed: () => "Wiederherstellungscode verwendet",
  SecondStepsRemoved: () => "Anmeldung in zwei Schritten aufgehoben",
  SignedIn: () => "Angemeldet",
  SignInFailed: () => "Anmeldung fehlgeschlagen",
  EntryLinkMade: ({ name }) => `Einen Link erstellt, der ${name} anmeldet`,
  PhonePinMade: () => "Eine Telefon-PIN erstellt",
  IdentityConnected: ({ name }) => `Ein Konto bei ${name} verbunden`,
  IdentityDisconnected: ({ name }) => `Das Konto bei ${name} getrennt`,
  ApplicationAllowed: ({ name }) => `Der Anwendung ${name} die Anmeldung erlaubt`,
  ApplicationWithdrawn: ({ name }) => `Die Erlaubnis für ${name} widerrufen`,
  ApplicationSecretRenewed: ({ name }) => `${name} ein neues Geheimnis gegeben`,
  PhonePinCompared: ({ isRight }) =>
    isRight ? "Die richtige Telefon-PIN wurde genannt" : "Eine falsche Telefon-PIN wurde genannt",
  EntryLinksAllowed: ({ on }) => (on ? "Links zum Anmelden erlaubt" : "Links zum Anmelden abgelehnt"),
  VisitorBlocked: ({ network }) =>
    `Anmeldung ans Team aus ${network} nach zu vielen Fehlversuchen vorübergehend gesperrt`,
  ActingBegun: () => "Handeln im Namen des Kunden begonnen",
  RecordSaved: ({ record, name }) => `${records[record]} „${name}“ gespeichert`,
  RecordDeleted: ({ record, name }) => `${records[record]} „${name}“ gelöscht`,
  RecordsArranged: ({ record }) => `Reihenfolge geändert: ${records[record]}`,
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
});

export const installation: Messages["installation"] = {
  full: "Voller Zugriff",
  support: "Support",
  billing: "Buchhaltung",
};
