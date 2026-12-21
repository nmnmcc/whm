import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "Name",
    nameHint: "Es steht bei Ihren Antworten auf Anfragen.",
    language: "Sprache",
    languageHint: "Für diese Seiten und für die E-Mails, die Sie bekommen.",
    timeZone: "Zeitzone",
    timeZoneNone: "Die Ihres Browsers",
    signature: "Signatur in Anfragen",
    signatureHint: "Sie steht unter jeder Ihrer Antworten.",
    picture: "Bild",
    pictureHint:
      "Es steht für Sie über jeder Seite und in der Liste der Administrationskonten. Ein quadratisches Bild wirkt am besten.",
    pictureSave: "Bild übernehmen",
    pictureRemove: "Bild entfernen",
    afterAnswer: "Nachdem Sie eine Anfrage beantwortet haben",
    afterAnswers: { stay: "Dort bleiben", list: "Zurück zur Liste", next: "Weiter zur nächsten, die wartet" },
    notices: "E-Mails über",
    noticesHint:
      "Nur über das, was die Rolle zu sehen erlaubt. Anfragen werden allen in der Abteilung gemeldet und, sobald sie jemandem zugewiesen sind, nur noch dieser Person.",
    notice: {
      tickets: "Neue Nachrichten in Anfragen",
      orders: "Neue Bestellungen",
      customers: "Angaben, die Kundinnen und Kunden ändern",
      failures: "Fehlgeschlagene Aufgaben",
      disputes: "Angefochtene Zahlungen",
      security: "Zu viele fehlgeschlagene Anmeldungen beim Team",
      domains: "Abweichungen bei Registraren",
    },
  },
  keys: {
    intro:
      "Mit einem Schlüssel kann ein Programm die API benutzen. Es darf, was Sie hier dafür auswählen, und nie mehr als Sie selbst.",
    manual: "Was die API kann (OpenAPI)",
    add: "Neuer Schlüssel",
    description: "Wofür ist er?",
    descriptionHint: "Damit Sie Ihre Schlüssel später auseinanderhalten können.",
    networks: "Von wo er benutzt werden darf",
    networksHint:
      "Eine Adresse oder ein Netz pro Zeile, etwa 203.0.113.7 oder 2001:db8::/32. Ohne Angabe funktioniert der Schlüssel von überall.",
    permissions: "Was er darf",
    uses: "Was er getan hat",
    create: "Schlüssel erstellen",
    fresh: "Ihr neuer Schlüssel",
    freshHint: "Bitte kopieren Sie ihn jetzt und bewahren Sie ihn sicher auf. Er wird nie wieder angezeigt.",
    header: "Programme schicken ihn mit jeder Anfrage in diesem Header:",
    kept: "Ich habe ihn kopiert",
    anywhere: "Überall",
    createdAt: "Erstellt",
    lastUsedAt: "Zuletzt benutzt",
    never: "Noch nie",
    question: (name: string) => `Schlüssel „${name}“ entfernen?`,
    consequence: "Programme, die ihn benutzen, können ab sofort nichts mehr tun.",
  },
};
