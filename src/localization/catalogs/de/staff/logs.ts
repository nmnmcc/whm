import type { StaffTexts } from "../../en/staff/index.ts";

export const logs: StaffTexts["logs"] = {
  when: "Wann",
  activities: {
    what: "Was",
    who: "Wer",
    withKey: (key: string) => `Mit dem Schlüssel „${key}“`,
    customer: "Kundenkonto",
    ofOne: "Es werden nur die Aktivitäten eines Kundenkontos gezeigt.",
    ofPerson: "Es werden nur die Aktivitäten zur Anmeldung einer Person gezeigt.",
    ofKey: "Das ist nur, was Programme mit einem bestimmten API-Schlüssel getan haben.",
    ofAll: "Alle Aktivitäten zeigen",
    admin: "Ausgeführt von",
  },
  calls: {
    intro:
      "Was whm Panels, Registrare und Zahlungsanbieter gefragt hat, und was sie geantwortet haben. Passwörter und Schlüssel sind nicht enthalten.",
    module: "Modul",
    result: "Ergebnis",
    failed: "Fehlgeschlagen",
    succeeded: "Erfolgreich",
    request: "Anfrage",
    response: "Antwort",
  },
  mails: {
    intro: "E-Mails werden ohne das aufbewahrt, was darin geheim ist, etwa Passwörter und Links zum Anmelden.",
    subject: "Betreff",
    to: "An",
    date: "Datum",
    state: "Status",
    sent: "Gesendet",
    waiting: "Unterwegs",
    failed: "Nicht gesendet",
    error: "Warum sie nicht gesendet wurde",
    toCustomer: "Zum Kundenkonto",
  },
  failures: {
    intro:
      "Aufgaben, die whm nach mehreren Versuchen aufgegeben hat. Ist die Ursache behoben, lassen Sie sie wiederholen.",
    none: "Keine Aufgabe ist fehlgeschlagen.",
    task: "Aufgabe",
    trouble: "Ursache",
    fault: "Ein Fehler in whm:",
    dismiss: "Verwerfen",
    question: "Diese Aufgabe verwerfen?",
    consequence: "Sie wird nicht wiederholt. Was noch nötig ist, muss von Hand erledigt werden.",
  },
  daily: {
    title: "Tägliche Arbeiten",
    about:
      "Rechnungen, Erinnerungen, Sperren und Verlängerungen werden einmal am Tag erledigt. Sie können das auch sofort veranlassen. Nichts geschieht doppelt.",
    order: "Jetzt erledigen",
    ordered: "Es wird gerade erledigt. Was fehlschlägt, erscheint in der Liste oben.",
  },
};
