import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const search: StaffTexts["search"] = {
  label: "Alles durchsuchen",
  keys: "Auf jeder Seite öffnet die Taste / die Suche.",
  found: (count: Count) => plural(count, { one: `${count.text} Ergebnis`, other: `${count.text} Ergebnisse` }),
  pages: "Seiten",
  cards: "Hinterlegte Karten",
  tooShort: "Geben Sie mindestens drei Buchstaben ein.",
  nothing: "Es wurde nichts gefunden.",
  all: "Alle Treffer anzeigen",
  list: "Ganze Liste anzeigen",
  what: "Kunden und Kontakte finden Sie nach Name, Firma, E-Mail-Adresse, Telefonnummer oder USt-IdNr., Dienste nach Domain, Benutzername oder IP-Adresse, alles andere nach Nummer oder Name, Zahlungen nach der Nummer beim Zahlungsanbieter und hinterlegte Karten nach den letzten vier Ziffern. Einen Fehler von wsctl finden Sie über den Code, der angezeigt wurde.",
};
