import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const health: StaffTexts["health"] = {
  health: {
    well: "Alles, was wsctl prüft, ist in Ordnung.",
    fine: "Was in Ordnung ist",
    check: {
      DailyWorkLate: "Die täglichen Arbeiten laufen",
      JobsWaiting: "Aufgaben werden rechtzeitig erledigt",
      MailsOnlyLogged:
        "Es ist kein Mailserver eingerichtet. E-Mails stehen nur im Protokoll des Programms. Legen Sie ein E-Mail-Konto an, das sendet, oder bitten Sie die Person, die wsctl betreibt, WSCTL_SMTP_HOST zu setzen.",
      MailsNotSent: "E-Mails gehen hinaus",
      WorkFailed: "Keine Aufgabe ist endgültig fehlgeschlagen",
      SystemSilent: "Andere Systeme antworten",
      HookFailing: "Benachrichtigungen kommen an",
      TestMode: "Zahlungsanbieter und Registrare arbeiten im Echtbetrieb",
      OneStepOnly: "Wer vollen Zugriff hat, meldet sich in zwei Schritten an",
    },
    DailyWorkLate: {
      never:
        "Die täglichen Arbeiten wurden noch nie erledigt. Bis dahin wird nichts berechnet, angemahnt oder gesperrt. Läuft wsctl ununterbrochen?",
      since: (moment: string) =>
        `Die täglichen Arbeiten wurden zuletzt am ${moment} erledigt. Bis zum nächsten Mal wird nichts berechnet, angemahnt oder gesperrt. Läuft wsctl ununterbrochen?`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} Aufgabe wartet seit ${moment}. Läuft wsctl ununterbrochen?`,
        other: `${jobs.text} Aufgaben warten, die älteste seit ${moment}. Läuft wsctl ununterbrochen?`,
      }),
    MailsOnlyLogged:
      "Es ist kein Mailserver eingerichtet. E-Mails stehen nur im Protokoll des Programms. Wer wsctl betreibt, setzt WSCTL_SMTP_HOST.",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} E-Mail der letzten sieben Tage ging nicht hinaus.`,
        other: `${mails.text} E-Mails der letzten sieben Tage gingen nicht hinaus.`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} Aufgabe ist endgültig fehlgeschlagen.`,
        other: `${jobs.text} Aufgaben sind endgültig fehlgeschlagen.`,
      }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} hat zuletzt nicht geantwortet, innerhalb eines Tages ${calls.text}-mal.`,
        other: `${name} hat zuletzt nicht geantwortet, innerhalb eines Tages ${calls.text}-mal.`,
      }),
    HookFailing: (name: string, moment: string) => `Die Benachrichtigung „${name}“ kommt seit ${moment} nicht an.`,
    TestMode: (name: string) => `${name} läuft im Testbetrieb. Nichts, was darüber geht, ist echt.`,
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} Administrationskonto hat vollen Zugriff und ist nur mit einem Passwort geschützt.`,
        other: `${admins.text} Administrationskonten haben vollen Zugriff und sind nur mit einem Passwort geschützt.`,
      }),
    vitals: "Worauf wsctl läuft",
    engine: "Läuft mit",
    database: "Größe der Datenbank",
    attachments: "Anhänge",
    files: (files: Count, size: string) =>
      plural(files, { one: `${files.text} Datei, ${size}`, other: `${files.text} Dateien, ${size}` }),
    jobs: "Wartende Aufgaben",
    backups:
      "wsctl macht keine Datensicherung. In Ihre gehören die Datenbank, das Verzeichnis der Anhänge und der geheime Schlüssel.",
  },
  first: {
    intro:
      "Von der leeren Installation zur ersten Bestellung. Ein Schritt ist erledigt, sobald es das gibt, worum es geht. Sie können später zu jedem zurückkehren.",
    all: "Alle Schritte",
    done: "Erledigt",
    optional: "Optional",
    open: "Noch zu tun",
    ready: "Ihre Kundschaft kann kommen. Alles, was sie braucht, ist da.",
    left: (steps: Count) =>
      plural(steps, {
        one: `Es fehlt noch ${steps.text} Schritt, bis Ihre Kundschaft kommen kann.`,
        other: `Es fehlen noch ${steps.text} Schritte, bis Ihre Kundschaft kommen kann.`,
      }),
    go: "Erste Schritte anzeigen",
    step: {
      company: {
        title: "Das Unternehmen",
        text: "Name, Anschrift und E-Mail-Adresse stehen auf Rechnungen und in E-Mails.",
      },
      security: {
        title: "Ein zweiter Schritt bei der Anmeldung",
        text: "Wer vollen Zugriff hat, sollte mehr als ein Passwort brauchen, bevor hier die Zugangsdaten Ihrer Server stehen.",
      },
      mail: {
        title: "E-Mails",
        text: "Legen Sie ein E-Mail-Konto an, das sendet, oder bitten Sie die Person, die wsctl betreibt, mit WSCTL_SMTP_HOST einen Mailserver festzulegen. Senden Sie sich danach aus einer E-Mail-Vorlage einen Test.",
      },
      taxes: {
        title: "Steuern",
        text: "Nur wenn Sie welche berechnen: Schalten Sie sie in den Einstellungen ein, und legen Sie für jede Steuer eine Regel an.",
      },
      currencies: {
        title: "Weitere Währungen",
        text: "Preise können in mehreren Währungen angegeben sein. Die aus der Installation gibt es schon.",
      },
      payment: {
        title: "Ein Weg zu bezahlen",
        text: "Schalten Sie mindestens einen Zahlungsanbieter oder die Überweisung ein. Beginnen Sie im Testbetrieb des Anbieters.",
      },
      server: {
        title: "Ein Server",
        text: "Wenn ein Panel Konten einrichten soll. Ohne Server macht das Ihr Team von Hand.",
      },
      product: {
        title: "Ein Produkt",
        text: "Legen Sie eine Gruppe an und darin ein Produkt mit seinen Preisen. Es steht sofort im Shop.",
      },
      registrar: {
        title: "Ein Registrar",
        text: "Wenn Sie Domains verkaufen. Ohne Registrar registriert Ihr Team jede von Hand.",
      },
      extensions: {
        title: "Domainendungen",
        text: "Jede Endung, die Sie verkaufen, mit ihren Preisen.",
      },
      colleagues: {
        title: "Das Team",
        text: "Eine Rolle legt fest, was jemand sehen und tun darf. Alle im Team bekommen eine E-Mail, um ein Passwort zu wählen.",
      },
      order: {
        title: "Die erste Bestellung",
        text: "Bestellen Sie etwas im eigenen Shop, und bezahlen Sie im Testbetrieb. So sehen Sie, was Ihre Kundschaft sehen wird.",
      },
    },
  },
};
