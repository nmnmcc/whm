import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

export const campaigns: StaffTexts["campaigns"] = {
  intro:
    "Eine Kampagne ist eine E-Mail an viele Kundenkonten. Über Bedingungen legen Sie fest, wen Sie meinen. Verschickt wird sie in Portionen, sodass Sie jederzeit anhalten können.",
  none: "Es gibt noch keine Kampagnen.",
  add: "Neue Kampagne",
  state: "Status",
  starts: "Beginn",
  ends: "Ende",
  recipients: "Empfänger",
  nameHint: "Nur Ihr Team sieht ihn.",
  conditions: "Empfängerkreis",
  conditionsHint:
    "Was Sie leer lassen, spielt keine Rolle. Von mehreren Häkchen in einer Liste muss eines zutreffen. Geschlossene Konten bekommen nie E-Mails.",
  status: "Status",
  countries: "Länder",
  languages: "Sprachen",
  registeredFrom: "Registriert ab",
  registeredUntil: "Registriert bis",
  services: "Nur mit diesen Diensten",
  addService: "Bedingung zu Diensten hinzufügen",
  domains: "Nur mit diesen Domains",
  addDomain: "Bedingung zu Domains hinzufügen",
  fields: "Nur mit diesen Zusatzfeldern",
  addField: "Bedingung zu einem Zusatzfeld hinzufügen",
  field: "Feld",
  fieldIs: "Wert",
  fieldsHint: "Ohne Wert zählt jeder eingetragene, und ein Kästchen muss angekreuzt sein.",
  filledIn: "ausgefüllt",
  quantityHint: "Zweimal null bedeutet: Konten, die nichts davon haben.",
  atLeast: "Mindestens",
  atMost: "Höchstens",
  noLimit: "unbegrenzt",
  cycles: "Abrechnungszeiträume",
  fit: (count: Count) =>
    plural(count, {
      one: `Derzeit erfüllt ${count.text} Konto diese Bedingungen.`,
      other: `Derzeit erfüllen ${count.text} Konten diese Bedingungen.`,
    }),
  everyone: "Alle Kundenkonten",
  portions: "Portionen",
  portionsHint: "Kleine Portionen schonen den Mailserver und lassen Zeit zum Anhalten, falls etwas nicht stimmt.",
  portion: "Konten auf einmal",
  minutes: "Minuten bis zu den nächsten",
  start: "Versand",
  startHint:
    "Wer die E-Mail bekommt, steht fest, sobald die Kampagne beginnt. Wer vorher das Konto schließt oder keine Neuigkeiten mehr wünscht, wird ausgelassen.",
  at: "Zeitpunkt",
  atHint: "Leer lassen, um sofort zu beginnen.",
  begin: "Beginnen",
  steps: {
    withdraw: "Zurück zum Entwurf",
    pause: "Anhalten",
    resume: "Fortsetzen",
    cancel: "Vorzeitig beenden",
    retry: "Fehlgeschlagene erneut senden",
  },
  cancelQuestion: "Diese Kampagne vorzeitig beenden?",
  cancelConsequence:
    "Wer die E-Mail noch nicht bekommen hat, bekommt sie nicht mehr. Fortsetzen lässt sich die Kampagne danach nicht.",
  progress: "Fortschritt",
  receipts: {
    waiting: "Wartet",
    ordered: "Unterwegs",
    sent: "Gesendet",
    returned: "Zurückgekommen",
    failed: "Fehlgeschlagen",
    skipped: "Ausgelassen",
  },
  nobody: "Niemand.",
  customer: "Kundenkonto",
  error: "Grund",
  mail: "Die E-Mail",
  copy: "Kopie anlegen",
  question: (name: string): string => `${name} löschen?`,
  consequence: "Damit wird auch die Liste der Empfänger gelöscht. Die gesendeten E-Mails bleiben im Protokoll.",
  followUps: {
    intro:
      "Diese E-Mails gehen mit der täglichen Arbeit von selbst hinaus, einige Tage vor oder nach einem Ereignis und jedes Mal nur einmal.",
    none: "Es gibt noch keine Folgemails.",
    add: "Neue Folgemail",
    enabled: "Eingeschaltet",
    off: "Aus",
    enabledHint: "Sie gilt ab dem Tag, an dem Sie sie einschalten. Was davor lag, wird nicht nachgeholt.",
    moment: "Wann",
    moments: {
      Registered: "Tage nach der Registrierung",
      Ordered: "Tage nach einer angenommenen Bestellung",
      Renewal: "Tage vor der Verlängerung eines Dienstes",
      Ended: "Tage nach dem Ende eines Dienstes",
    },
    days: "Tage",
    of: "Nur für diese Dienste",
    customers: "Nur für diese Kundenkonten",
    when: {
      Registered: (count: Count) =>
        plural(count, {
          one: `${count.text} Tag nach der Registrierung`,
          other: `${count.text} Tage nach der Registrierung`,
        }),
      Ordered: (count: Count) =>
        plural(count, {
          one: `${count.text} Tag nach einer Bestellung`,
          other: `${count.text} Tage nach einer Bestellung`,
        }),
      Renewal: (count: Count) =>
        plural(count, {
          one: `${count.text} Tag vor einer Verlängerung`,
          other: `${count.text} Tage vor einer Verlängerung`,
        }),
      Ended: (count: Count) =>
        plural(count, {
          one: `${count.text} Tag nach dem Ende eines Dienstes`,
          other: `${count.text} Tage nach dem Ende eines Dienstes`,
        }),
    },
    sent: "Gesendet",
    last: "Zuletzt",
    consequence: "Damit gehen keine weiteren E-Mails hinaus. Die gesendeten bleiben im Protokoll.",
  },
};
