import type { StaffTexts } from "../../en/staff/index.ts";

export const views: StaffTexts["views"] = {
  save: "Ansicht speichern",
  add: "Ansicht speichern",
  edit: "Ansicht bearbeiten",
  name: "Name",
  conditions: "Bedingungen",
  condition: "Bedingung",
  value: "Wert",
  more: "Neue Bedingung",
  others: "Außerdem auf einen Datensatz begrenzt, etwa ein Kundenkonto",
  matches: "Treffer",
  readers: "Sichtbar für",
  reader: { Self: "Nur mich", Everyone: "Das ganze Team", Role: "Eine Rolle" },
  role: "Rolle",
  watch: "Neue Treffer per E-Mail melden",
  watchHint: "Höchstens einmal in der Stunde",
  question: (name) => `Ansicht „${name}“ löschen`,
  consequence: "Die Einträge darin bleiben erhalten",
};
