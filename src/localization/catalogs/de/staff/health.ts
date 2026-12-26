import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const health: StaffTexts["health"] = {
  health: {
    well: "Alles in Ordnung",
    fine: "In Ordnung",
    check: {
      ServerSilent: "Server",
      DailyWorkLate: "Tägliche Arbeiten",
      JobsWaiting: "Wartezeit der Aufgaben",
      MailsOnlyLogged: "Mailserver",
      MailsNotSent: "Versand der E-Mails",
      MailsReturned: "Zustellung der E-Mails",
      WorkFailed: "Abschluss der Aufgaben",
      SystemSilent: "Verbundene Systeme",
      UseUnknown: "Verbrauch der Dienste",
      FilesUnavailable: "Dateien zum Herunterladen",
      HookFailing: "Benachrichtigungen",
      KeyEnding: "API-Schlüssel",
      SecretEnding: "Zugangsdaten der Verbindungen",
      TestMode: "Zahlungsanbieter und Registrare",
      BackupLate: "Sicherungen",
      DiskFull: "Speicherplatz",
      MailServerClosed: "Zugang zum Mailserver",
      SenderUnproven: "SPF und DMARC",
      ProxyUnknown: "Webserver vor wsctl",
      ClocksApart: "Uhren",
      OneStepOnly: "Anmeldung in zwei Schritten bei vollem Zugriff",
      TaskHeldBack: "Obergrenzen der täglichen Arbeiten",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `Server „${name}“ seit ${moment} nicht erreichbar: ${checks}`,
    DailyWorkLate: {
      never: "Tägliche Arbeiten noch nie erledigt; bis dahin keine Rechnungen, Mahnungen oder Sperrungen",
      since: (moment: string) =>
        `Tägliche Arbeiten zuletzt am ${moment} erledigt; seitdem keine Rechnungen, Mahnungen oder Sperrungen`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} Aufgabe wartet seit ${moment}`,
        other: `${jobs.text} Aufgaben warten, die älteste seit ${moment}`,
      }),
    MailsOnlyLogged: "Kein Mailserver; E-Mails nur im Protokoll des Programms",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} E-Mail der letzten 7 Tage nicht gesendet`,
        other: `${mails.text} E-Mails der letzten 7 Tage nicht gesendet`,
      }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} E-Mail der letzten 7 Tage zurückgekommen`,
        other: `${mails.text} E-Mails der letzten 7 Tage zurückgekommen`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, { one: `${jobs.text} fehlgeschlagene Aufgabe`, other: `${jobs.text} fehlgeschlagene Aufgaben` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} antwortet nicht; ${calls.text} fehlgeschlagener Aufruf innerhalb eines Tages`,
        other: `${name} antwortet nicht; ${calls.text} fehlgeschlagene Aufrufe innerhalb eines Tages`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        one: `Verbrauch von ${services.text} Dienst seit zwei Tagen unbekannt, ohne Angabe des Servers nicht berechnet`,
        other: `Verbrauch von ${services.text} Diensten seit zwei Tagen unbekannt, ohne Angabe der Server nicht berechnet`,
      }),
    FilesUnavailable: (files: Count) =>
      plural(files, {
        one: `${files.text} Datei lässt sich nicht herunterladen`,
        other: `${files.text} Dateien lassen sich nicht herunterladen`,
      }),
    HookFailing: (name: string, moment: string) => `Benachrichtigung „${name}“ seit ${moment} nicht zugestellt`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `API-Schlüssel „${name}“ von ${owner} läuft am ${moment} ab`,
      over: (name: string, owner: string, moment: string) =>
        `API-Schlüssel „${name}“ von ${owner} am ${moment} abgelaufen`,
    },
    SecretEnding: {
      soon: (name: string, day: string) => `Zugangsdaten von ${name} laufen am ${day} ab`,
      over: (name: string, day: string) => `Zugangsdaten von ${name} am ${day} abgelaufen`,
    },
    TestMode: (name: string) => `${name} im Testmodus`,
    BackupLate: {
      never: "Noch keine Sicherung; täglich eine geplant",
      since: (moment: string) => `Letzte Sicherung am ${moment}; täglich eine geplant`,
    },
    TaskHeldBack: (task: string, count: string, limit: string) =>
      `${task}: ${count} Einträge, Obergrenze ${limit}; wartet auf Freigabe`,
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} Administrationskonto mit vollem Zugriff nur mit Passwort geschützt`,
        other: `${admins.text} Administrationskonten mit vollem Zugriff nur mit Passwort geschützt`,
      }),
    DiskFull: (free: string, size: string) =>
      `Nur ${free} von ${size} frei auf dem Datenträger mit den Dateien von wsctl`,
    MailServerClosed: (server: string, detail: string) => `Kein Zugang zum Mailserver ${server} (${detail})`,
    SenderUnproven: (domain: string, records: string) => `Kein Eintrag für ${records} im DNS von ${domain}`,
    ProxyUnknown: "Webserver vor wsctl fehlt in WSCTL_TRUSTED_PROXIES; alle Besuche haben dieselbe Adresse",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        one: `Uhren von wsctl und seiner Datenbank weichen um ${seconds.text} Sekunde ab`,
        other: `Uhren von wsctl und seiner Datenbank weichen um ${seconds.text} Sekunden ab`,
      }),
    copy: "Als JSON kopieren",
    download: "Herunterladen (JSON)",
    checkAgain: "Erneut prüfen",
    checked: "Alle Systeme geprüft",
    systems: "Angebundene Systeme",
    part: "Komponente",
    unasked: "Noch nicht geprüft",
    day: "Letzte 24 Stunden",
    silent: (slots: Count) =>
      plural(slots, {
        one: `Keine Antwort in ${slots.text} halben Stunde der letzten 24 Stunden`,
        other: `Keine Antwort in ${slots.text} halben Stunden der letzten 24 Stunden`,
      }),
    response: "Antwortzeit",
    checkedAt: "Letzte Prüfung",
    at: (server: string, part: string) => `${server}: ${part}`,
    wrong: "Problem",
    value: "Wert",
    lastTime: "Zuletzt",
    waiting: (jobs: Count) => plural(jobs, { one: `${jobs.text} wartet`, other: `${jobs.text} warten` }),
    sized: (value: string, detail: string) => `${value}, ${detail}`,
    vitals: "Diese Installation",
    engine: "Laufzeitumgebung",
    commit: "Commit",
    disk: "Freier Speicherplatz",
    ofDisk: (free: string, size: string) => `${free} von ${size}`,
    dailyWork: "Letzte tägliche Arbeiten",
    noDailyWork: "Nie",
    database: "Größe der Datenbank",
    attachments: "Anhänge",
    files: (files: Count, size: string) =>
      plural(files, { one: `${files.text} Datei, ${size}`, other: `${files.text} Dateien, ${size}` }),
    jobs: "Wartende Aufgaben",
    lastBackup: "Letzte Sicherung",
    noBackup: "Keine",
    planBackups: "Sicherungen einrichten",
    lastUpdate: "Letzte Aktualisierung",
    fromTo: (from: string | null, to: string) =>
      from === null ? `die Erweiterungen von ${to}` : `von ${from} auf ${to}`,
    backupBefore: "Sicherung vor dem letzten Update",
  },
  first: {
    all: "Alle Schritte",
    done: "Erledigt",
    later: "Optional",
    open: "Offen",
    ready: "Keine erforderlichen Schritte offen",
    left: (steps: Count) =>
      plural(steps, {
        one: `${steps.text} erforderlicher Schritt offen`,
        other: `${steps.text} erforderliche Schritte offen`,
      }),
    go: "Erste Schritte anzeigen",
    step: {
      company: "Unternehmen",
      security: "Anmeldung in zwei Schritten",
      mail: "E-Mails",
      taxes: "Steuern",
      currencies: "Weitere Währungen",
      payment: "Zahlungsarten",
      server: "Server",
      product: "Produkte",
      registrar: "Registrare",
      extensions: "Domainendungen",
      colleagues: "Team",
      order: "Erste Bestellung",
    },
  },
};
