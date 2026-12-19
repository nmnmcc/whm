import type { CustomerTexts } from "../../en/customer/index.ts";

export const support: CustomerTexts["support"] = {
  tickets: {
    subject: "Betreff",
    department: "Abteilung",
    state: "Status",
    lastReply: "Letzte Nachricht",
    empty: "Sie haben uns noch nicht geschrieben.",
  },
  question: {
    visitor: "Wenn Sie ein Konto haben, melden Sie sich bitte zuerst an. Dann wissen wir, um welche Dienste es geht.",
    email: "E-Mail-Adresse",
    emailHint: "Dorthin geht unsere Antwort.",
    department: "Abteilung",
    service: "Dienst",
    noService: "Kein bestimmter",
    subject: "Betreff",
    message: "Nachricht",
    priority: "Priorität",
    send: "Senden",
    nobody: "Zurzeit nimmt hier niemand Nachrichten entgegen.",
  },
  ticket: {
    sent: "Danke, Ihre Nachricht ist bei uns.",
    number: "Nummer",
    guest: "Nur die Adresse dieser Seite führt hierher zurück. Sie steht auch in unseren E-Mails zu dieser Anfrage.",
    you: "Sie",
    reply: "Schreiben Sie uns",
    live: "Neue Antworten erscheinen hier von selbst.",
    closed: "Diese Anfrage ist geschlossen. Wenn Sie noch einmal schreiben, wird sie wieder geöffnet.",
    solved: "Ist alles geklärt? Dann können Sie die Anfrage schließen. Eine neue Nachricht öffnet sie wieder.",
    close: "Anfrage schließen",
    rate: "Wie gut war diese Antwort?",
  },
};
