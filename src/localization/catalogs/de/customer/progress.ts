import type { CustomerTexts } from "../../en/customer/index.ts";

export const progress: CustomerTexts["progress"] = {
  title: "Fortschritt",
  task: "Aufgabe",
  by: "Durch",
  steps: { payment: "Zahlung", review: "Prüfung", done: "Fertig" },
  payment: (amount) => `Zahlung von ${amount}`,
  review: (order) => `Prüfung der Bestellung ${order}`,
  domain: (target) => `Umstellung der Domain auf ${target}`,
  waiting: "Nicht begonnen",
  missing: "Fehlt",
  underWay: "Läuft",
  done: "Erledigt",
};
