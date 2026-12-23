import { Array } from "effect";

import type { ProjectChange, RecordKind, TicketChange } from "#domain/Activity";
import type { DailyTask } from "#domain/DailyWork";
import { endonyms } from "#domain/Language";
import type { ServerCheck } from "#domain/Vocabulary";

import type { Format } from "../../Format.ts";
import type { Messages } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("de");
const years = (n: Count) => plural(n, { one: `${n.text} Jahr`, other: `${n.text} Jahre` });

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Rechnung ${number} – ${company}`,
  keeping: (company) => `Zahlungsmittel für ${company}`,
  onward: "Weiter zum Zahlungsanbieter",
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
  worked: (what, hours, rate) => `${what} (${hours} Std. zu ${rate})`,
  projectTask: (project, task) => `${project}: ${task}`,
  option: (name, choice) => `${name}: ${choice}`,
  setupFee: (name) => `${name} – Einrichtungsgebühr`,
  promotion: (code, name) => `Aktion ${code} – ${name}`,
  registration: (domain, n) => `Registrierung von ${domain} für ${years(n)}`,
  transfer: (domain, n) => `Transfer von ${domain}, verlängert um ${years(n)}`,
  renewal: (domain, n) => `Verlängerung von ${domain} um ${years(n)}`,
  change: (from, to) => `Wechsel von ${from} zu ${to}`,
  changedOptions: (name) => `Geänderte Optionen von ${name}`,
  usage: (metric, what) => `${metric}: ${what}`,
  used: {
    average: (used, included) =>
      `Im Durchschnitt der Tage: ${used}${included === null ? "" : `, enthalten: ${included}`}`,
    sum: (used, included) => `Verbraucht: ${used}${included === null ? "" : `, enthalten: ${included}`}`,
  },
  charged: (quantity, price, part, amount) =>
    `${quantity} × ${price}${part === null ? "" : ` × ${part} des Monats`} = ${amount}`,
  quote: (number, subject) => `Angebot ${number}: ${subject}`,
  deposit: (share, what) => `Anzahlung (${share}): ${what}`,
  rest: (share, what) => `Restbetrag (${share}): ${what}`,
  lateFee: "Gebühr für verspätete Zahlung",
  late: {
    grace: (domain) => `Gebühr für die verspätete Verlängerung von ${domain}`,
    redemption: (domain) => `Gebühr für die Wiederherstellung von ${domain}`,
  },
  funds: "Kontoguthaben",
  refunded: "Zahlung erstattet",
  withdrawn: "Rechnung storniert",
  replaced: "Durch eine andere Rechnung ersetzt",
  paidLate: "Zahlung überfällig",
  neverPaid: "Nicht bezahlt",
  serviceEnds: "Dienst wird nicht fortgesetzt",
  notRenewed: "Domain wird nicht verlängert",
  extraEnds: "Zusatzleistung der Domain beendet",
  changeWithdrawn: "Änderung zurückgenommen",
  orderWithdrawn: "Bestellung storniert",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Zahlung überfällig",
  WithParent: () => "Zusammen mit dem zugehörigen Dienst gesperrt",
  Limit: () => "Der Verbrauch dieses Monats hat die dafür festgelegte Grenze erreicht",
  Staff: ({ note }) => (note === "" ? "Entscheidung unseres Teams" : note),
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Verrechnet mit Rechnung ${number}`,
  Overpaid: ({ invoice: number }) => `Überzahlung der Rechnung ${number}`,
  FundsAdded: ({ invoice: number }) => `Aufgeladen mit Rechnung ${number}`,
  Received: ({ payment }) => `Zahlung ${payment}`,
  PaidOut: ({ payment }) => `Auszahlung ${payment}`,
  InvoiceCancelled: ({ invoice: number }) => `Rückbuchung aus stornierter Rechnung ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Rückbuchung aus verringerter Rechnung ${number}`,
  PaymentCredited: ({ payment }) => `Gutschrift der Zahlung ${payment}`,
  OrderWithdrawn: ({ order }) => `Zahlung für zurückgezogene Bestellung ${order}`,
  RefundTaken: ({ refund }) => `Ausgezahlt mit Erstattung ${refund}`,
  PaymentStruck: ({ payment }) => `Zahlung ${payment} ausgebucht`,
  WrittenOff: ({ refund }) => `Ausgebucht: Erstattung ${refund} enthielt bereits verbrauchtes Guthaben`,
  Downgraded: ({ service }) => `Nicht genutzte Laufzeit von ${service}`,
  Commission: () => "Partnerprovision",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}: ${from === null ? "" : `${from} → `}${to ?? "–"}`;

/** The same for a project. */
const projectChanged = ({ field, from, to }: ProjectChange): string =>
  `${vocabulary.projectField[field]}: ${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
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
  accessPoint: "Peppol-Zugangspunkt",
  authority: "Steuerbehörde",
  boardNote: "Notiz an der Pinnwand",
  calendarEvent: "Termin",
  campaign: "Kampagne",
  billable: "Abrechnungsposten",
  cannedReply: "Textbaustein",
  category: "Kategorie",
  contact: "Kontakt",
  currency: "Währung",
  customer: "Kundenkonto",
  customerGroup: "Kundengruppe",
  department: "Abteilung",
  domain: "Domain",
  followUp: "Folgemail",
  extensionCategory: "Kategorie von Endungen",
  field: "Zusatzfeld",
  download: "Datei zum Herunterladen",
  export: "Export",
  gateway: "Zahlungsart",
  hook: "Benachrichtigung",
  mailAccount: "E-Mail-Konto",
  mailFilter: "E-Mail-Filter",
  networkIssue: "Netzwerkmeldung",
  optionGroup: "Optionsgruppe",
  order: "Bestellung",
  orderLabel: "Bestellstatus",
  plugin: "Erweiterung",
  picture: "Bild",
  product: "Produkt",
  productGroup: "Produktgruppe",
  projectStatus: "Status für Projekte",
  promotion: "Aktion",
  quote: "Angebot",
  registrar: "Registrar",
  role: "Rolle",
  server: "Server",
  serverGroup: "Servergruppe",
  service: "Dienst",
  store: "Bucket",
  settings: "Einstellungen",
  taskList: "Aufgabenliste",
  taxRule: "Steuerregel",
  template: "E-Mail-Vorlage",
  ticketRule: "Regel für Anfragen",
  ticketStatus: "Status für Anfragen",
  tld: "Domainendung",
  todo: "Aufgabe",
  user: "Person",
};

const dailyTasks = ({ list }: Format, tasks: ReadonlyArray<DailyTask>): string =>
  list(Array.map(tasks, (task) => vocabulary.dailyTask[task]));

/** Where a server is asked whether it works. */
const asked = ({ list }: Format, checks: ReadonlyArray<ServerCheck>): string =>
  list(Array.map(checks, (check) => vocabulary.serverCheck[check]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Rechnungsentwurf über ${format.money(total)} angelegt`,
  DraftDeleted: ({ total }) => `Rechnungsentwurf über ${format.money(total)} gelöscht`,
  DraftEdited: () => "Rechnungsentwurf bearbeitet",
  DraftCancelled: () => "Rechnungsentwurf storniert",
  InvoiceCreated: ({ invoice: number, total }) => `Rechnung ${number} über ${format.money(total)} erstellt`,
  InvoiceIssued: ({ invoice: number }) => `Rechnung ${number} ausgestellt`,
  InvoiceEdited: ({ invoice: number }) => `Rechnung ${number} bearbeitet`,
  InvoiceReduced: ({ invoice: number }) => `Posten aus Rechnung ${number} entfernt`,
  InvoiceCancelled: ({ invoice: number }) => `Rechnung ${number} storniert`,
  InvoicePaid: ({ invoice: number }) => `Rechnung ${number} bezahlt`,
  LateFeeAdded: ({ invoice: number, fee }) =>
    `Verspätungsgebühr von ${format.money(fee)} auf Rechnung ${number} gesetzt`,
  InvoiceDeferred: ({ invoice: number, due }) =>
    `Zahlungsfrist von Rechnung ${number} bis ${format.day(due)} verlängert`,
  InvoiceResent: ({ invoice: number }) => `Rechnung ${number} erneut gesendet`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === ""
      ? `Rechnung ${number} kann beliebig bezahlt werden`
      : `Rechnung ${number} wird über ${gateway} bezahlt`,
  InvoiceReplaced: ({ invoice: number, by }) => `Rechnung ${number} durch ${by} ersetzt`,
  InvoiceHeld: ({ invoice: number, hold }) => `Rechnung ${number} zurückgestellt: ${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `Rechnung ${number} wird wieder angemahnt`,
  InvoiceReopened: ({ invoice: number }) => `Rechnung ${number} ist wieder offen`,
  CreditNoteIssued: ({ invoice: number, note, total }) =>
    `Rechnungskorrektur ${note} über ${format.money(total)} zu Rechnung ${number} ausgestellt`,
  DebitNoteIssued: ({ invoice: number, note, total }) =>
    `Nachbelastung ${note} über ${format.money(total)} zu Rechnung ${number} ausgestellt`,
  PaymentStruck: ({ invoice: number, amount, reference }) =>
    `Zahlung ${reference} über ${format.money(amount)} für Rechnung ${number} ausgebucht`,
  NumberAdvanced: ({ document, number }) => `Nächste Nummer gesetzt: ${vocabulary.documentKind[document]} ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `${format.money(amount)} für Rechnung ${number} über ${gateway} erhalten (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} der Zahlung ${reference} für Rechnung ${number} erstattet`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} der Zahlung ${reference} für Rechnung ${number} in Guthaben umgewandelt`,
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `Zahlung von ${format.money(amount)} für Rechnung ${number} über ${gateway} begonnen`,
  PaymentFailed: ({ invoice: number, gateway, reason }) =>
    `Zahlung der Rechnung ${number} über ${gateway} fehlgeschlagen: ${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `Einzug von ${format.money(amount)} für Rechnung ${number} über ${gateway}${method === "" ? "" : ` (${method})`} fehlgeschlagen: ${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `Erstattung ${refund} der Zahlung ${payment} über ${gateway} fehlgeschlagen: ${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `${format.money(amount)} ohne Rechnung über ${gateway} erhalten (${reference})`,
  MoneyPaidOut: ({ amount, gateway, reference }) => `${format.money(amount)} über ${gateway} ausgezahlt (${reference})`,
  MoneyReturned: ({ amount, reference }) => `${format.money(amount)} der Zahlung ${reference} ohne Rechnung erstattet`,
  MoneyStruck: ({ amount, reference }) => `${format.money(amount)} des Zahlungsvorgangs ${reference} ausgebucht`,
  TransactionEdited: ({ reference }) => `Zahlungsvorgang ${reference} bearbeitet`,
  InvoicesGathered: ({ amount, invoices }) =>
    `${invoices} für eine Zahlung über ${format.money(amount)} zusammengestellt`,
  PaymentMissing: ({ invoice: number }) => `Die erwartete Zahlung für Rechnung ${number} ist nicht eingetroffen`,
  CreditAdjusted: ({ amount, note }) => `Guthaben um ${format.money(amount)} geändert: ${note}`,
  StatementSent: ({ span }) => `Kontoauszug für ${format.span(span)} gesendet`,
  CustomerDataExported: ({ parts }) =>
    `Daten des Kontos als Datei abgerufen: ${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `Zahlungsmittel ${label} gespeichert`,
  PayMethodPreferred: ({ label }) => `Zahlungsmittel ${label} für automatische Zahlungen gewählt`,
  PayMethodRemoved: ({ label }) => `Zahlungsmittel ${label} entfernt`,
  PayMethodChanged: ({ label }) => `Zahlungsmittel ${label} geändert`,
  PayMethodLapsed: ({ label }) => `Zahlungsmittel ${label} kann nicht mehr belastet werden und wurde entfernt`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `Die Kundschaft ficht ${format.money(amount)} der Zahlung ${payment} an (${reference})`,
  DisputeChanged: ({ reference, state }) => `Streitfall ${reference}: ${vocabulary.disputeState[state]}`,
  DeliveryChanged: ({ correction, invoice: number, state }) =>
    correction === null
      ? `Rechnung ${number} über Peppol: ${vocabulary.deliveryState[state]}`
      : `${vocabulary.documentKind[correction.kind]} ${correction.number} zu Rechnung ${number} über Peppol: ${vocabulary.deliveryState[state]}`,
  DisputeAnswered: ({ reference, isSubmitted }) =>
    isSubmitted
      ? `Nachweise für Streitfall ${reference} eingereicht`
      : `Nachweise für Streitfall ${reference} verfasst`,
  DisputeAccepted: ({ reference }) => `Streitfall ${reference} aufgegeben`,
  OrderPlaced: ({ order }) => `Bestellung ${order} aufgegeben`,
  OrderAccepted: ({ order }) => `Bestellung ${order} angenommen`,
  OrderCancelled: ({ order }) => `Bestellung ${order} storniert`,
  OrderMarkedFraud: ({ order }) => `Bestellung ${order} als Betrug markiert`,
  OrderReopened: ({ order }) => `Bestellung ${order} auf „Ausstehend“ zurückgesetzt`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `Status der Bestellung ${order} entfernt` : `Bestellung ${order} mit Status „${label}“ versehen`,
  OrderReferred: ({ order, affiliate }) => `Bestellung ${order} dem Partnerkonto „${affiliate}“ zugeordnet`,
  OrderNotReferred: ({ order }) => `Bestellung ${order} keinem Partnerkonto mehr zugeordnet`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `${format.money(amount)} der Rechnung ${number} in Guthaben umgewandelt, da Bestellung ${order} zurückgezogen wurde`,
  ServiceEdited: ({ service }) => `Dienst ${service} bearbeitet`,
  ServicePasswordShown: ({ service }) => `Passwort des Dienstes ${service} angezeigt`,
  ServiceFieldPasswordShown: ({ field, service }) => `Passwort unter „${field}“ von Dienst ${service} angezeigt`,
  MailboxMade: ({ service, address }) => `Postfach ${address} für Dienst ${service} angelegt`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Dienst ${service} eingerichtet`,
      suspend: `Dienst ${service} gesperrt`,
      unsuspend: `Sperre des Dienstes ${service} aufgehoben`,
      terminate: `Dienst ${service} gelöscht`,
      change: `Tarif des Dienstes ${service} im Panel geändert`,
      password: `Passwort des Dienstes ${service} geändert`,
      login: `Im Panel des Dienstes ${service} angemeldet`,
      start: `Maschine des Dienstes ${service} gestartet`,
      shutdown: `Maschine des Dienstes ${service} heruntergefahren`,
      reboot: `Maschine des Dienstes ${service} neu gestartet`,
      reinstall: `Maschine des Dienstes ${service} neu installiert`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Sofortige Kündigung des Dienstes ${service} beantragt`,
      end_of_period: `Kündigung des Dienstes ${service} zum Ende der Laufzeit beantragt`,
    })[kind],
  CancellationDismissed: ({ service }) => `Kündigung des Dienstes ${service} zurückgenommen`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `Verbrauchsgrenze des Dienstes ${service} aufgehoben`
      : `Verbrauch des Dienstes ${service} auf ${format.money(limit)} im Monat begrenzt`,
  UsageReported: ({ service }) => `Verbrauch des Dienstes ${service} gemeldet`,
  DueDayMoved: ({ service, due }) =>
    `Tage des Dienstes ${service} bis zur neuen Fälligkeit am ${format.day(due)} in Rechnung gestellt`,
  UpgradeApplied: ({ service }) => `Tarif des Dienstes ${service} geändert`,
  ServiceTakenOver: ({ service }) => `Dienst ${service} von seinem Server übernommen`,
  ServiceLost: ({ service }) => `Dienst ${service} beendet, dessen Konto sein Server nicht mehr hat`,
  ServiceCorrected: ({ service }) => `Dienst ${service} an die Angaben seines Servers angeglichen`,
  ServiceEntered: ({ service }) => `Dienst ${service} von Hand eingetragen`,
  ServiceHandedOver: ({ service, from, to }) => `Dienst ${service} von ${from} auf ${to} übertragen`,
  PricesChanged: ({ of, count }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Preis von ${format.number(count)} Dienst geändert`,
          other: `Preise von ${format.number(count)} Diensten geändert`,
        })
      : plural(format.count(count), {
          one: `Preis von ${format.number(count)} Domain geändert`,
          other: `Preise von ${format.number(count)} Domains geändert`,
        }),
  DomainEdited: ({ domain }) => `Domain ${format.host(domain)} bearbeitet`,
  DomainEntered: ({ domain }) => `Domain ${format.host(domain)} von Hand eingetragen`,
  DomainHandedOver: ({ domain, from, to }) => `Domain ${format.host(domain)} von ${from} auf ${to} übertragen`,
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
  CampaignMoved: ({ name, status }) => `Kampagne „${name}“: ${vocabulary.campaignStatus[status]}`,
  QuoteHeld: ({ quote }) => `Angebot ${quote} zurückgestellt`,
  QuoteWithdrawn: ({ quote }) => `Angebot ${quote} zurückgezogen`,
  ProjectCreated: ({ project }) => `Projekt „${project}“ angelegt`,
  ProjectEdited: ({ changes, project }) =>
    `Projekt „${project}“ bearbeitet: ${Array.join(Array.map(changes, projectChanged), "; ")}`,
  ProjectDeleted: ({ project }) => `Projekt „${project}“ gelöscht`,
  TaskAdded: ({ project, projectTask: task }) => `Aufgabe „${task}“ zum Projekt „${project}“ hinzugefügt`,
  TaskEdited: ({ project, projectTask: task }) => `Aufgabe „${task}“ im Projekt „${project}“ bearbeitet`,
  TaskDone: ({ project, projectTask: task }) => `Aufgabe „${task}“ im Projekt „${project}“ als erledigt markiert`,
  TaskReopened: ({ project, projectTask: task }) =>
    `Aufgabe „${task}“ im Projekt „${project}“ als nicht erledigt markiert`,
  TaskRemoved: ({ project, projectTask: task }) => `Aufgabe „${task}“ aus dem Projekt „${project}“ entfernt`,
  TasksArranged: ({ project }) => `Aufgaben des Projekts „${project}“ neu geordnet`,
  TaskListTaken: ({ list, project }) => `Aufgaben der Liste „${list}“ zum Projekt „${project}“ hinzugefügt`,
  TimerStarted: ({ project }) => `Zeitmessung im Projekt „${project}“ gestartet`,
  TimerStopped: ({ minutes, project }) => `Zeitmessung im Projekt „${project}“ nach ${format.minutes(minutes)} beendet`,
  TimeEntered: ({ minutes, project }) => `${format.minutes(minutes)} Arbeitszeit im Projekt „${project}“ erfasst`,
  TimeEdited: ({ project }) => `Arbeitszeit im Projekt „${project}“ bearbeitet`,
  TimeRemoved: ({ project }) => `Arbeitszeit im Projekt „${project}“ entfernt`,
  TimeBilled: ({ amount, minutes, project }) =>
    `${format.minutes(minutes)} Arbeitszeit im Projekt „${project}“ für ${format.money(amount)} abgerechnet`,
  ProjectFileAdded: ({ file, project }) => `${file} zum Projekt „${project}“ hinzugefügt`,
  ProjectFileRemoved: ({ file, project }) => `${file} aus dem Projekt „${project}“ entfernt`,
  ProjectNoted: ({ project }) => `Nachricht an das Team im Projekt „${project}“ geschrieben`,
  ProjectMessaged: ({ project }) => `Nachricht an die Kundschaft im Projekt „${project}“ geschrieben`,
  ProjectTicketLinked: ({ project, ticket }) => `Anfrage ${ticket} mit dem Projekt „${project}“ verknüpft`,
  ProjectTicketUnlinked: ({ project, ticket }) =>
    `Verknüpfung der Anfrage ${ticket} mit dem Projekt „${project}“ gelöst`,
  ProjectInvoiceLinked: ({ invoice: number, project }) => `Rechnung ${number} mit dem Projekt „${project}“ verknüpft`,
  ProjectInvoiceUnlinked: ({ invoice: number, project }) =>
    `Verknüpfung der Rechnung ${number} mit dem Projekt „${project}“ gelöst`,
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
  TicketEdited: ({ ticket, changes }) =>
    `Anfrage ${ticket} bearbeitet: ${Array.join(Array.map(changes, changed), "; ")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `${format.list(Array.map(fields, (name) => `„${name}“`))} in Anfrage ${ticket} geändert`,
  TicketFieldPasswordShown: ({ field, ticket }) => `Passwort unter „${field}“ in Anfrage ${ticket} angezeigt`,
  TicketDeleted: ({ ticket }) => `Anfrage ${ticket} gelöscht`,
  TicketsMerged: ({ ticket, merged }) => `${format.list(merged)} mit Anfrage ${ticket} zusammengeführt`,
  TicketSplit: ({ ticket, into }) => `Nachrichten aus Anfrage ${ticket} in die neue Anfrage ${into} verschoben`,
  TicketMessageEdited: ({ ticket }) => `Nachricht in Anfrage ${ticket} bearbeitet`,
  TicketMessageDeleted: ({ ticket }) => `Nachricht in Anfrage ${ticket} gelöscht`,
  TicketRuled: ({ rule, ticket }) => `Regel „${rule}“ auf Anfrage ${ticket} angewendet`,
  TicketPlanned: ({ ticket }) => `Für Anfrage ${ticket} etwas geplant`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `Für Anfrage ${ticket} Geplantes ausgeführt`,
      dropped: `Für Anfrage ${ticket} Geplantes verworfen`,
      failed: `Für Anfrage ${ticket} Geplantes ist fehlgeschlagen`,
    })[state],
  TicketJudged: ({ ticket }) => `Hilfe in der Anfrage ${ticket} bewertet`,
  TicketClosed: ({ ticket }) => `Anfrage ${ticket} geschlossen`,
  AccountCreated: () => "Konto angelegt",
  AccountClosed: () => "Konto geschlossen",
  CustomerErased: () => "Kundendaten gelöscht, die Buchungen bleiben",
  CustomersMerged: ({ from }) => `Konto ${from} mit diesem zusammengeführt`,
  AccountMarked: ({ status }) =>
    ({ active: "Als aktiv gekennzeichnet", inactive: "Als inaktiv gekennzeichnet" })[status],
  AccountEntered: () => "In dieses Konto gewechselt",
  AccountJoined: () => "Einladung zum Konto angenommen",
  AccountLeft: () => "Konto verlassen",
  OwnerChanged: ({ owner }) => `Konto an ${owner} übergeben`,
  ProfileChanged: () => "Kontodaten geändert",
  TermChanged: ({ on, term }) =>
    on ? `Vereinbart: ${vocabulary.term[term]}` : `Gilt nicht mehr: ${vocabulary.term[term]}`,
  GroupChanged: ({ group }) => (group === null ? "Aus der Gruppe genommen" : `In die Gruppe ${group} aufgenommen`),
  FieldPasswordShown: ({ field }) => `Passwort unter „${field}“ angezeigt`,
  PayerChanged: ({ payer }) =>
    payer === null
      ? "Lässt Rechnungen wieder auf die Kundin oder den Kunden ausstellen"
      : `Lässt Rechnungen auf ${payer} ausstellen`,
  MailsChosen: () => "Ausgewählt, welche E-Mails ankommen sollen",
  ReceivingChosen: () => "Ausgewählt, wie Rechnungen ankommen",
  ConsentGiven: ({ words }) =>
    words === null ? "Möchte Neuigkeiten und Angebote" : `Möchte Neuigkeiten und Angebote: „${words}“`,
  ConsentWithdrawn: () => "Möchte keine Neuigkeiten und Angebote mehr",
  EmailChanged: ({ email }) => `E-Mail-Adresse in ${email} geändert`,
  EmailVerified: () => "E-Mail-Adresse bestätigt",
  TaxIdConfirmed: ({ taxId }) => `Steuerbehörde hat die Nummer ${taxId} bestätigt`,
  TaxIdUnknown: ({ taxId }) => `Steuerbehörde kennt die Nummer ${taxId} nicht`,
  PasswordChanged: () => "Passwort geändert",
  PersonConfirmed: () => "Identität erneut bestätigt",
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
  SigningKeyReplaced: () => "Den Schlüssel ersetzt, der für Anwendungen unterschreibt",
  PhonePinCompared: ({ isRight }) =>
    isRight ? "Die richtige Telefon-PIN wurde genannt" : "Eine falsche Telefon-PIN wurde genannt",
  EntryLinksAllowed: ({ on }) => (on ? "Links zum Anmelden erlaubt" : "Links zum Anmelden abgelehnt"),
  MailsSwitched: ({ on }) => (on ? "E-Mail-Versand wieder aufgenommen" : "E-Mail-Versand angehalten"),
  MailReturned: ({ reason, recipient, subject }) => `E-Mail „${subject}“ an ${recipient} zurückgekommen: ${reason}`,
  VisitorBlocked: ({ network }) =>
    `Anmeldung ans Team aus ${network} nach zu vielen Fehlversuchen vorübergehend gesperrt`,
  ActingBegun: () => "Handeln im Namen des Kunden begonnen",
  RecordSaved: ({ record, name }) => `${records[record]} „${name}“ gespeichert`,
  ServerSilent: ({ checks, name }) => `Server „${name}“ ist nicht mehr erreichbar: ${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `Server „${name}“ ist wieder erreichbar: ${asked(format, checks)}`,
  ServerEntered: ({ name }) => `Am Panel des Servers „${name}“ angemeldet`,
  CertificateTrusted: ({ fingerprint, name }) =>
    `Zertifikat ${fingerprint} des Servers „${name}“ als vertrauenswürdig bestätigt`,
  RecordDeleted: ({ record, name }) => `${records[record]} „${name}“ gelöscht`,
  TextReworded: ({ language, text }) => `Text der Seiten geändert (${endonyms[language]}): ${text}`,
  RecordsArranged: ({ record }) => `Reihenfolge geändert: ${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) =>
    `${plural(format.count(count), { one: `${format.number(count)} Aktionscode`, other: `${format.number(count)} Aktionscodes` })} mit dem Anfang ${prefix} angelegt`,
  PricesAdopted: ({ registrar, extensions }) =>
    `Preise von ${plural(format.count(extensions), { one: `${format.number(extensions)} Endung`, other: `${format.number(extensions)} Endungen` })} von ${registrar} übernommen`,
  ExtensionsChanged: ({ extensions }) =>
    `${plural(format.count(extensions), { one: `${format.number(extensions)} Domainendung`, other: `${format.number(extensions)} Domainendungen` })} auf einmal geändert`,
  UnionRulesAdded: ({ rules }) =>
    `${plural(format.count(rules), { one: `${format.number(rules)} Steuerregel`, other: `${format.number(rules)} Steuerregeln` })} für die Europäische Union angelegt`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `Wechselkurse der Europäischen Zentralbank vom ${format.day(day)} übernommen, denen die Preise folgten`
      : `Wechselkurse der Europäischen Zentralbank vom ${format.day(day)} übernommen`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Steuersatz für ${format.country(country)} von ${format.rate(before)} auf ${format.rate(rate)} geändert`,
  JobRetried: ({ task, subject }) => `Fehlgeschlagene Aufgabe erneut gestartet: ${vocabulary.task[task]} (${subject})`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]} (${subject})`;
    if (to === null)
      return from === null ? `Arbeit für alle freigegeben: ${work}` : `Arbeit von ${from} zurückgenommen: ${work}`;
    return from === null ? `Arbeit an ${to} übergeben: ${work}` : `Arbeit von ${from} an ${to} übergeben: ${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `Frist für Arbeit aufgehoben: ${vocabulary.queueKind[kind]} (${subject})`
      : `Frist für Arbeit auf den ${format.day(dueOn)} gesetzt: ${vocabulary.queueKind[kind]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Fehlgeschlagene Aufgabe verworfen: ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null
      ? "Tägliche Arbeiten von Hand gestartet"
      : `Aufgaben der täglichen Arbeiten von Hand gestartet: ${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `Test über die Benachrichtigung ${hook} gesendet`,
  DailyWorkDone: ({ failures, tasks }) => {
    const failed = plural(format.count(failures), {
      one: `${format.number(failures)} Fehler`,
      other: `${format.number(failures)} Fehlern`,
    });
    if (tasks === null)
      return failures === 0 ? "Tägliche Arbeiten abgeschlossen" : `Tägliche Arbeiten mit ${failed} abgeschlossen`;
    return failures === 0
      ? `Aufgaben der täglichen Arbeiten abgeschlossen: ${dailyTasks(format, tasks)}`
      : `Aufgaben der täglichen Arbeiten mit ${failed} abgeschlossen: ${dailyTasks(format, tasks)}`;
  },
  HostedLooksOrdered: ({ services }) =>
    `Erneute Prüfung ${plural(format.count(services), { one: `der Domain von ${format.number(services)} Hosting-Dienst`, other: `der Domains von ${format.number(services)} Hosting-Diensten` })} angestoßen`,
  FileHomeChanged: ({ fileKind, store }) =>
    `Ablageort von Dateien geändert: ${vocabulary.fileKind[fileKind]} → ${store ?? "dieser Server"}`,
  FilesMoved: ({ fileKind, files }) =>
    `${plural(format.count(files), { one: `${format.number(files)} Datei`, other: `${format.number(files)} Dateien` })} verschoben: ${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null
      ? "Tägliche Sicherungen ausgeschaltet"
      : `Tägliche Sicherungen gehen nach ${where}, aufbewahrt für ${plural(format.count(keepDays), { one: `${format.number(keepDays)} Tag`, other: `${format.number(keepDays)} Tage` })}`,
  BackupKeyMade: () => "Neuen Schlüssel für die Anmeldung beim Sicherungsserver erstellt",
  BackupMade: ({ name, size }) => `Sicherung erstellt: ${name} (${format.fileSize(size)})`,
  BackupTaken: ({ name }) => `Sicherung heruntergeladen: ${name}`,
  VersionChanged: ({ backup, from, to }) =>
    `${from === null ? `Erweiterungen von wsctl ${to} aktualisiert` : `wsctl von ${from} auf ${to} aktualisiert`}. Zuvor wurde die Sicherung ${backup} erstellt`,
  NoteAdded: ({ sticky }) => (sticky ? "Angeheftete Notiz hinzugefügt" : "Notiz hinzugefügt"),
  NoteEdited: ({ sticky }) => (sticky ? "Angeheftete Notiz geändert" : "Notiz geändert"),
  NoteRemoved: () => "Notiz entfernt",
  AccountFileAdded: ({ shared, title }) =>
    shared ? `Datei „${title}“ für den Kunden freigegeben` : `Datei „${title}“ abgelegt`,
  AccountFileChanged: ({ shared, title }) =>
    shared ? `Datei „${title}“ geändert, die der Kunde sieht` : `Datei „${title}“ geändert, die nur das Team sieht`,
  AccountFileRemoved: ({ title }) => `Datei „${title}“ entfernt`,
  TicketBilled: ({ amount, description, ticket }) =>
    `${format.money(amount)} für „${description}“ in Anfrage ${ticket} abgerechnet`,
});

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "Präfix des ersten Nameservers",
  secondPrefix: "Präfix des zweiten Nameservers",
  prefixHint: "Etwa ns1, woraus beim Hostnamen server1.example.com der Name ns1.example.com wird.",
};

export const installation: Messages["installation"] = {
  full: "Voller Zugriff",
  support: "Support",
  billing: "Buchhaltung",
  onHold: "Zurückgestellt",
  inProgress: "In Bearbeitung",
  notSetUp: "wsctl läuft, ist aber noch nicht eingerichtet. Den Link dafür finden Sie in der Ausgabe des Servers.",
};

export const event: Messages["event"] = {
  customer: "Kundenkonto",
  subject: "Betreff",
  department: "Abteilung",
  assignee: "Zuständig",
  product: "Produkt",
  domain: "Domain",
  total: "Gesamtbetrag",
  status: "Status",
  open: "In wsctl öffnen",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `Einzurichten: ${service}`,
      suspend: `Zu sperren: ${service}`,
      unsuspend: `Wieder freizugeben: ${service}`,
      terminate: `Zu löschen: ${service}`,
      change: `Zu ändern: ${service}`,
    })[action],
  note: "Dieser Dienst hat kein Panel, daher hat wsctl dies auf keinem Server erledigt. Erledigen Sie es von Hand, wie auf seiner Seite angegeben, und antworten Sie dann der Kundschaft oder schließen Sie die Anfrage.",
};
