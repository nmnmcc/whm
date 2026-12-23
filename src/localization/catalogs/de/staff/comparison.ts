import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const comparison: StaffTexts["comparison"] = {
  open: "Konten vergleichen",
  views: "Konten und Dienste",
  agree: (count: Count) =>
    plural(count, { one: `${count.text} Konto ohne Unterschiede`, other: `${count.text} Konten ohne Unterschiede` }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} Konto eines Resellers, nicht aufgeführt`,
      other: `${count.text} Konten von Resellern, nicht aufgeführt`,
    }),
  account: "Konto",
  username: "Benutzername",
  customer: "Kundenkonto",
  state: "Zustand",
  stray: {
    tab: "Nur auf dem Server",
    accounts: "Zu übernehmende Konten",
    plan: (name: string) => `Tarif „${name}“`,
    noPlan: "Ohne Tarif",
    all: (count: Count) => plural(count, { one: "Das Konto", other: `Alle ${count.text} Konten` }),
    product: "Produkt",
    newProduct: "Neues Produkt",
    cycle: "Abrechnungszeitraum",
    price: "Preis",
    email: "E-Mail-Adresse",
    newCustomer: "Neu",
    nobody: "Weder Adresse noch Domain",
    since: "Seit",
    billing: "Kundschaft und Abrechnung",
    group: "Gruppe neuer Produkte",
    newGroup: (server: string) => `Neue Gruppe „${server}“`,
    due: "Bezahlt bis",
    anniversary: "Nächster Einrichtungstag im Zeitraum",
    oneDay: "Derselbe Tag für alle",
    dueOn: "Tag",
    invites: "Neuen Kundenkonten einen Passwortlink senden",
    submit: "Übernehmen",
    taken: (count: Count) =>
      plural(count, { one: `${count.text} Konto übernommen`, other: `${count.text} Konten übernommen` }),
    left: "Nicht übernommen",
    why: "Grund",
    empty: "Keine Konten ohne Dienst",
  },
  lost: {
    tab: "Nur hier",
    intro: "Abrechnung endet; Server bleibt unverändert",
    services: "Zu beendende Dienste",
    all: (count: Count) => plural(count, { one: "Der Dienst", other: `Alle ${count.text} Dienste` }),
    service: "Dienst",
    submit: "Dienste beenden",
    ended: "Dienste beendet",
    empty: "Keine Dienste ohne Konto",
  },
  different: {
    tab: "Abweichend",
    service: "Dienst",
    differences: "Hier und auf dem Server",
    kinds: {
      Domain: "Domain",
      Username: "Benutzername",
      Address: "IP-Adresse",
      Plan: "Tarif",
      Status: "Zustand",
      Since: "Seit",
    },
    change: (kind: string, here: string, there: string) => `${kind}: ${here} → ${there}`,
    none: "keiner",
    noProduct: "Kein Produkt mit diesem Tarif",
    submit: "Vom Server übernehmen",
    corrected: "Dienste angeglichen",
    empty: "Keine Unterschiede",
  },
};
