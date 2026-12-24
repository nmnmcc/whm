import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const comparison: StaffTexts["comparison"] = {
  open: "Kontenabgleich",
  again: "Erneut abgleichen",
  checked: "Konten abgeglichen",
  at: "Letzter Abgleich",
  accounts: "Konten",
  agreeing: "Übereinstimmend",
  different: "Abweichend",
  onlyThere: "Nur auf dem Server",
  onlyHere: "Nur in wsctl",
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} Konto eines Resellers, nicht aufgeführt`,
      other: `${count.text} Konten von Resellern, nicht aufgeführt`,
    }),
  views: "Konten und Dienste",
  differences: "Unterschiede",
  all: "Alle",
  empty: "Keine Unterschiede",
  noneAgrees: "Keine übereinstimmenden Konten",
  account: "Konto",
  username: "Benutzername",
  customer: "Kundenkonto",
  state: "Zustand",
  field: "Feld",
  treatment: "Behandlung",
  none: "keiner",
  noProduct: "Kein Produkt mit diesem Tarif",
  kinds: {
    Domain: "Domain",
    Username: "Benutzername",
    Address: "IP-Adresse",
    Plan: "Tarif",
    Status: "Zustand",
    Since: "Seit",
  },
  settle: { Here: "wsctl anpassen", There: "Server anpassen", End: "Dienst beenden" },
  apply: (count: Count) =>
    plural(count, { one: `${count.text} Änderung anwenden`, other: `${count.text} Änderungen anwenden` }),
  applied: (count: Count) =>
    plural(count, { one: `${count.text} Änderung angewendet`, other: `${count.text} Änderungen angewendet` }),
  ordered: (count: Count) =>
    plural(count, {
      one: `${count.text} Änderung beim Server in Auftrag gegeben`,
      other: `${count.text} Änderungen beim Server in Auftrag gegeben`,
    }),
  effects: {
    plan: (plan: string, name: string) => `Tarif „${plan}“, ${name}`,
    suspend: (name: string) => `${name} sperren`,
    resume: (name: string) => `${name} entsperren`,
    end: (service: string) => `Ende von ${service}`,
    monthly: (amount: string) => `${amount} / Monat`,
  },
  take: {
    title: (name: string) => `${name} übernehmen`,
    submit: "Übernehmen",
    newCustomer: "Neues Kundenkonto",
    another: "Anderes Kundenkonto",
    same: (plan: string) => `Weitere Konten mit dem Tarif „${plan}“`,
    sameNone: "Weitere Konten ohne Tarif",
    all: (count: Count) => plural(count, { one: "Das Konto", other: `Alle ${count.text} Konten` }),
    product: "Produkt",
    newProduct: "Neues Produkt",
    cycle: "Abrechnungszeitraum",
    price: "Preis",
    email: "E-Mail-Adresse",
    nobody: "Weder Adresse noch Domain",
    since: "Seit",
    group: "Gruppe neuer Produkte",
    newGroup: (server: string) => `Neue Gruppe „${server}“`,
    due: "Bezahlt bis",
    anniversary: "Nächster Einrichtungstag im Zeitraum",
    oneDay: "Derselbe Tag für alle",
    dueOn: "Tag",
    invites: "Neuen Kundenkonten einen Passwortlink senden",
    taken: (count: Count) =>
      plural(count, { one: `${count.text} Konto übernommen`, other: `${count.text} Konten übernommen` }),
    left: "Nicht übernommen",
    why: "Grund",
  },
};
