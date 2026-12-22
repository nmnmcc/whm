import type { Count } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

export const logs: StaffTexts["logs"] = {
  when: "Wann",
  activities: {
    withKey: (key: string) => `Mit dem Schlüssel „${key}“`,
    ofOne: "Es werden nur die Aktivitäten eines Kundenkontos gezeigt.",
    ofPerson: "Es werden nur die Aktivitäten zur Anmeldung einer Person gezeigt.",
    ofKey: "Das ist nur, was Programme mit einem bestimmten API-Schlüssel getan haben.",
    ofAll: "Die aller Konten zeigen",
    by: "Ausgeführt von",
    about: (customer: string) => `für ${customer}`,
  },
  calls: {
    intro:
      "Was wsctl Panels, Registrare und Zahlungsanbieter gefragt hat, und was sie geantwortet haben. Passwörter und Schlüssel sind nicht enthalten.",
    module: "Modul",
    result: "Ergebnis",
    failed: "Fehlgeschlagen",
    succeeded: "Erfolgreich",
    request: "Anfrage",
    response: "Antwort",
    search: "In den Anfragen suchen",
    none: "Wählen Sie einen Eintrag, um zu sehen, was gesagt wurde.",
    advice:
      "Die Antwort nennt den Grund. Oft liegt es an den hinterlegten Zugangsdaten. Was davon abhängt, wird noch einmal versucht und erscheint dann unter den fehlgeschlagenen Aufgaben.",
  },
  mails: {
    intro: "E-Mails werden ohne das aufbewahrt, was darin geheim ist, etwa Passwörter und Links zum Anmelden.",
    subject: "Betreff",
    to: "An",
    date: "Datum",
    state: "Status",
    toCustomer: "Zum Kundenkonto",
    states: {
      sent: "Gesendet",
      failed: "Nicht gesendet",
      withheld: "Zurückgehalten",
    },
    search: "Betreff oder Adresse",
    none: "Wählen Sie eine E-Mail, um sie zu lesen.",
    advice: {
      failed:
        "Der Mailserver hat sie nicht angenommen. Hat wsctl aufgegeben, lässt sich der Versand unter den fehlgeschlagenen Aufgaben wiederholen.",
      withheld: "Der Versand war angehalten, als sie anstand. Sie wird nicht nachträglich gesendet.",
    },
    rules: "Regeln für E-Mails",
    again: "Erneut senden",
    againIntro: (address: string) =>
      `Sie geht noch einmal an ${address}. Ändern Sie, was Sie möchten: Die E-Mail im Protokoll bleibt, wie sie war.`,
    sentAgain: "Die E-Mail ist erneut unterwegs.",
  },
  incoming: {
    intro: "Alle E-Mails an die Abteilungen, und was aus ihnen geworden ist.",
    search: "Betreff oder Absender",
    from: "Von",
    unknown: "Nicht angegeben",
    reason: "Grund",
    filter: "Filter, der zutraf",
    ticket: "Anfrage",
    toTicket: "Zur Anfrage",
    outcomes: {
      opened: "Neue Anfrage",
      answered: "Antwort",
      held: "Wartet in einer Anfrage",
      ignored: "Ignoriert",
      refused: "Abgewiesen",
    },
    reasons: {
      automatic: "Ein Programm hat sie geschrieben, etwa eine Abwesenheitsnotiz.",
      own: "Sie kommt von einer Ihrer eigenen Adressen.",
      filtered: "Sie ist unerwünscht.",
      too_many: "Von dieser Adresse kamen in kurzer Zeit zu viele E-Mails.",
      dismissed: "Jemand aus dem Team hat sie verworfen.",
      unreadable: "Sie ist nicht lesbar.",
      too_large: "Sie ist zu groß.",
      no_sender: "Es fehlt die Angabe, von wem sie stammt.",
      empty: "Sie enthält nichts außer dem, was sie zitiert.",
      no_department: "Keine Abteilung hat die Adresse, an die sie ging.",
      customers_only: "Die Abteilung nimmt nur E-Mails der Kundschaft an.",
      replies_only: "Die Abteilung nimmt neue Anfragen nur über die Website an.",
      ticket_closed: "Die Anfrage ist geschlossen, und E-Mails öffnen sie nicht wieder.",
    },
  },
  failures: {
    intro:
      "Aufgaben, die wsctl nach mehreren Versuchen aufgegeben hat. Ist die Ursache behoben, lassen Sie sie wiederholen.",
    none: "Keine Aufgabe ist fehlgeschlagen.",
    dismiss: "Verwerfen",
    question: "Diese Aufgabe verwerfen?",
    consequence: "Sie wird nicht wiederholt. Was noch nötig ist, muss von Hand erledigt werden.",
    retryAll: "Alle erneut versuchen",
    retried: "Alle werden erneut versucht. Was wieder fehlschlägt, erscheint hier.",
    about: (task: string, subject: string) => `${task}: ${subject}`,
    advice: {
      rule: "Ändern Sie, was dagegensteht, und versuchen Sie es dann erneut.",
      fault:
        "In wsctl ist etwas schiefgegangen. Was genau, steht im Protokoll des Programms. Versuchen Sie es erneut. Tritt es wieder auf, melden Sie es.",
      panel:
        "Das ist die Antwort des Servers. Prüfen Sie, ob er läuft, ob wsctl Zugang hat und ob das Konto dort vorhanden ist.",
      registrar: "Das ist die Antwort des Registrars. Prüfen Sie Ihr Guthaben dort und ob wsctl Ihr Konto nutzen darf.",
      processor:
        "Das ist die Antwort des Zahlungsanbieters. Prüfen Sie den Zugang. Die Rechnung kann weiterhin auf anderem Weg bezahlt werden.",
      accessPoint:
        "Das ist die Antwort des Zugangspunkts. Prüfen Sie dort den Schlüssel sowie die Peppol-IDs Ihres Unternehmens und des Kontos.",
      authority:
        "Das ist die Antwort der Steuerbehörde. Solange sie die Nummer nicht bestätigt, wird die Steuer wie ohne Nummer berechnet.",
      rates:
        "Die Datenbank der Europäischen Union hat nicht geantwortet. Die Sätze bleiben, wie sie sind. Morgen wird erneut angefragt.",
      mail: "Das ist die Antwort des Mailservers. Prüfen Sie die Adresse und das Konto, über das wsctl sendet.",
      hook: "Das ist die Antwort des Ziels, zu dem der Webhook führt. Prüfen Sie dort die Adresse und ob es noch annimmt, was wsctl sendet. Jeder Versuch ist beim Webhook aufgeführt.",
      plugin:
        "Die Erweiterung hat nicht zu Ende gebracht, was sie danach tut. Was in wsctl geschehen ist, bleibt bestehen. Versuchen Sie es erneut. Tritt es wieder auf, melden Sie es denen, die die Erweiterung entwickeln, zusammen mit dem, was im Protokoll des Programms steht.",
      mailbox:
        "Das ist die Antwort des Mailservers. Die E-Mails warten dort, bis wsctl sie lesen kann. Prüfen Sie das Konto.",
      wsctl:
        "Ein Teil der täglichen Aufgaben ist fehlgeschlagen. Das Protokoll des Programms nennt die Einzelheiten. Erledigtes wird nicht doppelt ausgeführt.",
      store:
        "Das ist die Antwort des Objektspeichers. Prüfen Sie den Bucket und seine Schlüssel. Die Dateien bleiben, wo sie sind, bis sie sich verschieben lassen.",
      backup:
        "Die Sicherung konnte nicht erstellt oder abgelegt werden. Prüfen Sie, wohin Sicherungen gehen und ob pg_dump auf diesem Server installiert ist. Die nächste wird morgen erstellt.",
    },
  },
  mistakes: {
    intro:
      "Wenn in wsctl selbst etwas schiefgeht, wird ein Code angezeigt. Hier finden Sie ihn wieder. Warum es passiert ist, steht im Protokoll des Programms in einer Zeile mit demselben Code.",
    code: "Code",
    where: "Wo",
    trace: "Trace",
  },
  daily: {
    days: "Tage",
    none: "Die täglichen Arbeiten wurden noch nie erledigt.",
    choose: "Wählen Sie einen Tag, um zu sehen, was an ihm erledigt wurde.",
    day: "Tag",
    ended: "Abgeschlossen",
    done: "Erledigt",
    failed: "Fehlgeschlagen",
    under: "Läuft noch oder wurde abgebrochen",
    what: "Was",
    subject: "Wofür",
    trouble: "Ursache",
    now: "Jetzt",
    nothing: "Es gab nichts zu tun.",
    doneCount: (count: Count) => `${count.text} erledigt`,
    failedCount: (count: Count) => `${count.text} fehlgeschlagen`,
    onlyFailed: "Nur Fehlgeschlagenes",
    late: "Die täglichen Arbeiten wurden nicht zur vorgesehenen Zeit erledigt. Läuft wsctl ständig? Bis dahin wird nichts berechnet, angemahnt oder gesperrt.",
    see: "Ansehen, was erledigt wurde",
    about:
      "Rechnungen, Erinnerungen, Sperren und Verlängerungen werden einmal am Tag erledigt. Sie können das auch sofort veranlassen. Nichts geschieht doppelt.",
    order: "Jetzt erledigen",
    ordered: "Es geht gleich los. Öffnen Sie diese Seite erneut, um zu sehen, was erledigt wurde.",
  },
  today: "Heute",
  yesterday: "Gestern",
  toList: "Alle Einträge",
};
