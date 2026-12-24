import type { CustomerTexts } from "../../en/customer/index.ts";

/** The texts of the pages about the projects of the customer. */
export const projects: CustomerTexts["projects"] = {
  title: "Projekt",
  state: "Status",
  progress: "Fortschritt",
  empty: "Keine Projekte",
  noFiles: "Keine Dateien",
  all: "Alle",
  open: "Laufend",
  done: "Abgeschlossen",
  begin: "Beginn",
  fee: "Kosten",
  upload: "Hochladen",
  source: "Herkunft",
  confirm: "Bestätigen",
  giveBack: "Zurückgeben",
  note: "Anmerkung",
  reply: "Nachricht",
  hourly: (price) => `${price} pro Stunde`,
  forTime: (price, hours) => `${price}, ${hours}`,
  ofLimit: (sofar, limit) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number) => `Anfrage ${number}`,
  settled: "Aufgabe erledigt",
  handedBack: "Zurück an das Team",
};
