import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} ist quelloffene Abrechnung und Automatisierung für Webhosting-Anbieter, eine Alternative zu WHMCS auf Ihrem eigenen Server.`,
  kind: "Software für Hosting-Anbieter",
  docs: "Dokumentation",
  source: "Quellcode",
  demo: "Demo öffnen",
  menu: "Website",
  status: (version) => `Version ${version} in Entwicklung`,
  opening: {
    heading: ["Ihr Hosting.", "Ihre Regeln."],
    about: [
      "Die quelloffene Alternative zu WHMCS. ",
      "Rechnungen, Zahlungen, Bereitstellung und Support auf Ihrem eigenen Server.",
    ],
  },
  workbench: {
    income: "Laufende Einnahmen",
    customers: "Kundenkonten",
    services: "Dienste",
    type: "Art",
    subject: "Betreff",
    customer: "Kundenkonto",
    status: "Status",
    ticket: "Anfrage",
    order: "Bestellung",
    service: "Dienst",
    invoice: "Rechnung",
    cancellation: "Kündigung",
    unanswered: "Unbeantwortet",
    paid: "Bezahlt",
    failed: "Nicht eingerichtet",
    overdue: "Überfällig",
    requested: "Beantragt",
  },
  money: {
    heading: ["Bezahlt ist,", "was angekommen ist."],
    about:
      "Der Server rechnet jeden Preis selbst nach. Als bezahlt gilt eine Rechnung nur durch gebuchte Zahlungen und gebuchtes Guthaben. Diese Regel steht in der Datenbank, und auch von Hand geschriebenes SQL kommt nicht daran vorbei.",
    attempts: {
      free: "Bestellung über 120,00 €, gesendet mit der Summe 0,00 €",
      marked: "Rechnung auf bezahlt gesetzt, ohne gebuchte Zahlung",
      twice: "Dieselbe Zahlung zweimal gebucht",
      refund: "Erstattung von 50,00 € auf eine Zahlung von 45,00 €",
    },
    refused: "Abgewiesen",
  },
  connections: {
    heading: ["Passt zu dem,", "was Sie nutzen."],
    about:
      "Fehlende Panels, Zahlungsanbieter und Registrare ergänzt eine Erweiterung. Auch alle, die hier oben stehen, sind Erweiterungen.",
    kinds: {
      panels: "Hosting-Panels",
      machines: "Virtuelle und Spieleserver",
      payments: "Zahlungen",
      domains: "Domains",
      taxes: "Steuern und E-Rechnung",
    },
    untried: "Die Anbindungen sind mit simulierten Systemen getestet, aber noch nicht mit echten Konten.",
  },
  move: {
    heading: ["Erst den Umzug proben.", "Das alte System bleibt unberührt."],
    about:
      "Kundenkonten, Dienste, Domains, Rechnungen und Anfragen kommen über die API von WHMCS oder aus CSV-Dateien. Die Probe berichtet über jeden Datensatz und nimmt danach alles zurück. Passwörter, die mit bcrypt, argon2id oder PBKDF2 gehasht wurden, gelten weiter.",
    columns: { records: "Datensätze", read: "Gelesen", ready: "Bereit", wrong: "Zu prüfen" },
    records: {
      customers: "Kundenkonten",
      services: "Dienste",
      domains: "Domains",
      invoices: "Rechnungen",
      tickets: "Anfragen",
    },
    done: "Probe beendet. Nichts wurde behalten.",
    sample: "Beispieldaten",
    untried: "Der Import aus WHMCS folgt der öffentlichen API-Referenz und lief noch mit keiner echten Installation.",
  },
  licence: {
    heading: ["Ihre Kundschaft wächst.", "Die Lizenz kostet nichts."],
    about:
      "Der gesamte Quellcode steht unter der AGPL. Sie können ihn lesen, ändern und weiter betreiben, auch wenn es uns nicht mehr gibt.",
    counts: { customers: "Kundenkonten", services: "Dienste", invoices: "Rechnungen", fee: "Ihre Lizenzgebühr" },
  },
  speed: {
    heading: "Mehr als zehnmal so schnell.",
    about:
      "Die gemischten Seiten eines Tages mit einem Prozessorkern je Programm, auf derselben Maschine und mit denselben Daten.",
    unit: "Seiten/s",
    method: "Messverfahren",
  },
  end: {
    heading: ["Glauben Sie uns nichts.", "Prüfen Sie es."],
    about:
      "Es ist neu, und noch kein Anbieter nutzt es im Betrieb. Das ganze System öffnet sich in Ihrem Browser, und der Quellcode liegt offen.",
  },
  missing: "Die gesuchte Seite gibt es nicht oder nicht mehr.",
};
