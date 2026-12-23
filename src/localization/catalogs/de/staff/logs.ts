import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("de");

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
      returned: "Zurückgekommen",
      failed: "Nicht gesendet",
      withheld: "Zurückgehalten",
    },
    search: "Betreff oder Adresse",
    none: "Wählen Sie eine E-Mail, um sie zu lesen.",
    advice: {
      returned:
        "Sie wurde gesendet, aber ein Mailserver hat sie zurückgegeben. Das ist seine Begründung. Niemand hat diese E-Mail gelesen: Fragen Sie nach einer anderen Adresse.",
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
      returned:
        "Ein Mailserver meldet, dass eine E-Mail von Ihnen nicht zugestellt werden konnte. Der Grund steht jetzt bei jener E-Mail.",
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
      file: "Diese eine E-Mail ließ sich nicht aufnehmen. Sie liegt noch im Postfach, und die anderen warten nicht auf sie. Versuchen Sie es erneut, sobald die Ursache behoben ist. Oder beantworten Sie sie im Postfach, löschen Sie sie dort und verwerfen Sie diesen Eintrag.",
      wsctl:
        "Ein Teil der täglichen Aufgaben ist fehlgeschlagen. Das Protokoll des Programms nennt die Einzelheiten. Erledigtes wird nicht doppelt ausgeführt.",
      store:
        "Das ist die Antwort des Objektspeichers. Prüfen Sie den Bucket und seine Schlüssel. Die Dateien bleiben, wo sie sind, bis sie sich verschieben lassen.",
      backup:
        "Die Sicherung konnte nicht erstellt oder abgelegt werden. Prüfen Sie, wohin Sicherungen gehen und ob pg_dump auf diesem Server installiert ist. Die nächste wird morgen erstellt.",
      prune:
        "Die Sicherung wurde erstellt, aber alte ließen sich nicht entfernen. Das ist die Antwort des Ablageorts. Prüfen Sie, ob wsctl dort Dateien löschen darf. Nach der nächsten Sicherung wird es erneut versucht.",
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
    history: "Erledigtes",
    parts: "Aufgaben",
    next: "Nächstes Mal",
    /** Each as something to do. */
    tasks: {
      tax_rates: "Veröffentlichte Steuersätze übernehmen",
      exchange_rates: "Wechselkurse von der Europäischen Zentralbank übernehmen",
      reprice: "Preise von Premium-Domains aktualisieren",
      meter: "Verbrauch des vergangenen Monats zusammenrechnen",
      invoice: "Rechnungen stellen",
      lapse: "Warten auf zugesagte Zahlungen beenden",
      charge: "Hinterlegte Zahlungsmittel belasten",
      warn_card: "Kundschaft über das Ablaufen ihrer Karte informieren",
      forget_card: "Abgelaufene Karten entfernen",
      remind: "Erinnerungen und Mahnungen senden",
      late_fee: "Verzugsgebühren berechnen",
      give_up: "Lange unbezahlte Rechnungen stornieren",
      end: "Gekündigte Dienste beenden",
      last_day: "Dienste an ihrem letzten Tag beenden",
      suspend: "Überfällige Dienste sperren",
      terminate: "Überfällige Dienste löschen",
      withdraw: "Unbezahlte Bestellungen stornieren",
      expire: "Domains ablaufen lassen oder in die Nachfrist setzen",
      extra_end: "Zusatzleistungen von Domains beenden",
      notice: "Ablaufhinweise für Domains senden",
      renew: "Bezahlte Domainverlängerungen erneut beauftragen",
      findings: "Bei Registraren gefundene Abweichungen melden",
      look: "Domains prüfen",
      rest: "Inaktive Kundenkonten markieren",
      tax_ids: "Steuernummern erneut prüfen",
      usage: "Server nach dem Verbrauch ihrer Dienste fragen",
      follow_up: "Folgemails verschicken",
      affiliate_month: "Monatszahlen an Partner senden",
      delete: "Alte Einträge löschen",
      erase: "Inaktive Kundenkonten löschen",
      sweep: "Nicht mehr verwendete Dateien entfernen",
      move: "Verschieben von Dateien fortsetzen",
      backup: "Sicherung beauftragen",
    },
    some: (count: Count) => plural(count, { one: `${count.text} Aufgabe`, other: `${count.text} Aufgaben` }),
    choose: "Wählen Sie einen Eintrag, um zu sehen, was erledigt wurde.",
    chooseTask: "Wählen Sie eine Aufgabe, um zu sehen, was dafür jetzt zu tun ist.",
    allTasks: "Alle Aufgaben",
    how: "Begonnen",
    by: {
      hour: "Von selbst",
      staff: (name: string) => `Von ${name}`,
      command: "Über die Befehlszeile",
    },
    progress: {
      waiting: "Wartet, bis es an der Reihe ist",
      under_way: "Läuft",
      broken_off: "Abgebrochen",
    },
    broken: "wsctl wurde dabei angehalten. Was von selbst oder auf dieser Seite begonnen hat, geht von selbst weiter.",
    took: "Dauer",
    last: "Zuletzt",
    never: "In letzter Zeit nicht erledigt",
    due: "Jetzt zu tun",
    dueNothing: "Zurzeit gibt es nichts zu tun.",
    dueCount: (count: Count) =>
      plural(count, {
        one: `Es gibt ${count.text} Sache zu erledigen.`,
        other: `Es gibt ${count.text} Dinge zu erledigen.`,
      }),
    dueFirst: (count: Count) => `Aufgeführt sind die ersten ${count.text}.`,
    orderOne: "Diese Aufgabe jetzt erledigen",
    order: "Alles jetzt erledigen",
    ordered: "Es geht gleich los.",
    about:
      "Rechnungen, Erinnerungen, Sperren und Verlängerungen werden einmal am Tag erledigt. Sie können auch sofort alles oder eine einzelne Aufgabe erledigen lassen. Nichts geschieht doppelt.",
    none: "Die täglichen Arbeiten wurden noch nie erledigt.",
    day: "Tag",
    ended: "Abgeschlossen",
    done: "Erledigt",
    failed: "Fehlgeschlagen",
    what: "Was",
    subject: "Wofür",
    trouble: "Ursache",
    now: "Jetzt",
    nothing: "Es gab nichts zu tun.",
    nothingYet: "Noch ist nichts erledigt.",
    doneCount: (count: Count) => `${count.text} erledigt`,
    failedCount: (count: Count) => `${count.text} fehlgeschlagen`,
    onlyFailed: "Nur Fehlgeschlagenes",
    late: "Die täglichen Arbeiten wurden nicht zur vorgesehenen Zeit erledigt. Läuft wsctl ständig? Bis dahin wird nichts berechnet, angemahnt oder gesperrt.",
    see: "Ansehen, was erledigt wurde",
  },
  today: "Heute",
  yesterday: "Gestern",
  toList: "Alle Einträge",
};
