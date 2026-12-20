import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const comparison: StaffTexts["comparison"] = {
  open: "Konten vergleichen",
  views: "Konten und Dienste",
  agree: (count: Count) =>
    plural(count, {
      one: `${count.text} Konto stimmt mit seinem Dienst überein.`,
      other: `${count.text} Konten stimmen mit ihren Diensten überein.`,
    }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} Konto eines Resellers bleibt außen vor, denn seine Kundschaft gehört dem Reseller.`,
      other: `${count.text} Konten von Resellern bleiben außen vor, denn ihre Kundschaft gehört den Resellern.`,
    }),
  account: "Konto",
  username: "Benutzername",
  customer: "Kundenkonto",
  state: "Zustand",
  stray: {
    tab: "Nur auf dem Server",
    intro:
      "Kein Dienst hier hat diese Konten. Die ausgewählten werden zu Diensten des Kundenkontos mit derselben E-Mail-Adresse oder eines neuen. Ein Konto ohne E-Mail-Adresse steht für postmaster an seiner Domain.",
    accounts: "Zu übernehmende Konten",
    plan: (name: string) => `Tarif „${name}“`,
    noPlan: "Ohne Tarif",
    all: (count: Count) => plural(count, { one: "Das Konto", other: `Alle ${count.text} Konten` }),
    product: "Produkt",
    newProduct: "Ein neues Produkt",
    newProductHint: "Es heißt wie der Tarif und erscheint nicht im Shop.",
    cycle: "Abrechnungszeitraum",
    price: "Preis",
    email: "E-Mail-Adresse",
    newCustomer: "Neu",
    nobody: "Niemand: weder Adresse noch Domain",
    since: "Seit",
    billing: "Kundschaft und Abrechnung",
    group: "Gruppe neuer Produkte",
    newGroup: (server: string) => `Eine neue Gruppe „${server}“`,
    due: "Bezahlt bis",
    anniversary: "Tag der Einrichtung",
    anniversaryHint: "Im Zeitraum des Kontos der nächste solche Tag nach heute.",
    oneDay: "Ein Tag für alle",
    dueOn: "Tag",
    invites: "Neuer Kundschaft einen Link zum Festlegen des Passworts senden",
    invitesHint: "Sonst können Sie ihn später auf der Seite des Kundenkontos senden.",
    submit: "Übernehmen",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} Konto ist jetzt ein Dienst.`,
        other: `${count.text} Konten sind jetzt Dienste.`,
      }),
    left: "Nicht übernommen",
    why: "Grund",
    empty: "Jedes Konto des Servers hat hier einen Dienst.",
  },
  lost: {
    tab: "Nur hier",
    intro:
      "Für diese Dienste hat der Server kein Konto. Beim Beenden wird der Server nicht gefragt, und sie werden nicht mehr abgerechnet.",
    services: "Zu beendende Dienste",
    all: (count: Count) => plural(count, { one: "Der Dienst", other: `Alle ${count.text} Dienste` }),
    service: "Dienst",
    submit: "Dienste beenden",
    ended: "Die Dienste sind beendet.",
    empty: "Jeder Dienst hier hat sein Konto auf dem Server.",
  },
  different: {
    tab: "Abweichend",
    intro: "Diese Konten sagen etwas anderes als ihre Dienste. Was Sie auswählen, übernehmen die Dienste vom Server.",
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
    noProduct: "Kein Produkt hat diesen Tarif.",
    submit: "Vom Server übernehmen",
    corrected: "Die Dienste sagen jetzt dasselbe wie der Server.",
    empty: "Jedes Konto sagt dasselbe wie sein Dienst.",
  },
};
