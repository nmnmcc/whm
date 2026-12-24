import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const search: StaffTexts["search"] = {
  label: "Alles durchsuchen",
  found: (count: Count) => plural(count, { one: `${count.text} Ergebnis`, other: `${count.text} Ergebnisse` }),
  pages: "Seiten",
  cards: "Hinterlegte Karten",
  tooShort: "Mindestens drei Buchstaben",
  nothing: "Keine Ergebnisse",
  all: "Alle Treffer anzeigen",
  nouns: { contact: "Kontakt", payment: "Zahlung", card: "Hinterlegte Karte", mistake: "Fehler von wsctl" },
  changed: "Letzte Aktivität",
  atLeast: (count) => `${count}+`,
};
