import { fullName, name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} ist freie Software für Webhosting-Anbieter: Abrechnung, Bereitstellung und Support.`,
  heading: "Maßstab\nund Ordnung",
  kind: "Software für Hosting-Anbieter",
  thought: [
    ["Ein Hosting-Unternehmen besteht aus Verträgen, Maschinen und Zeit."],
    [`${name} führt sie in einem System.`],
  ],
  ideas: {
    record: { name: "Protokoll", about: "Jede Änderung wird festgehalten." },
    time: { name: "Zeit", about: "Verlängerung, Zahlung und Ablauf richten sich nach dem Datum." },
    rule: { name: "Regel", about: "Die Regeln der Buchführung setzt die Datenbank durch." },
    ownership: { name: "Eigentum", about: "Software und Daten gehören denen, die sie betreiben." },
  },
  docs: "Dokumentation",
  demo: "Demo",
  source: "Quellcode",
  menu: "Website",
  status: (version) => `Version ${version} in Entwicklung`,
  missing: "Die gesuchte Seite gibt es nicht oder nicht mehr.",
};
