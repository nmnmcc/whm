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
      "Als bezahlt gilt eine Rechnung nur durch gebuchte Zahlungen und gebuchtes Guthaben. Auch von Hand geschriebenes SQL kommt daran nicht vorbei.",
    booked: "Gebucht",
    unbooked: "Nicht gebucht",
  },
  connections: {
    heading: ["Passt zu dem,", "was Sie nutzen."],
    about: "Fehlende Panels, Zahlungsanbieter und Registrare ergänzt eine Erweiterung.",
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
      "Die Probe prüft jeden Datensatz und nimmt danach alles zurück. Passwörter, die mit bcrypt, argon2id oder PBKDF2 gehasht wurden, gelten weiter.",
    old: "Ihr System",
    rehearsal: "Probe",
    untried: "Der Import aus WHMCS folgt der öffentlichen API-Referenz und lief noch mit keiner echten Installation.",
  },
  licence: {
    heading: ["Ihre Kundschaft wächst.", "Die Lizenz kostet nichts."],
    about: "Der gesamte Quellcode steht unter der AGPL. Er läuft weiter, auch wenn es uns nicht mehr gibt.",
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
    about: "Es ist neu, und noch kein Anbieter nutzt es im Betrieb. Das ganze System öffnet sich in Ihrem Browser.",
  },
  missing: "Die gesuchte Seite gibt es nicht oder nicht mehr.",
};
