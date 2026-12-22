import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Unternehmen",
    look: "Aussehen",
    front: "Startseite",
    frame: "Menü und Fuß",
    web: "Suche, Statistik, Skripte",
    documents: "Dokumente",
    maintenance: "Wartung",
    invoices: "Rechnungen",
    services: "Bestellungen und Dienste",
    domains: "Domains",
    taxes: "Steuern",
    accounts: "Konten",
    security: "Anmeldung und Sicherheit",
    retention: "Aufbewahrung von Daten",
    affiliates: "Partnerprogramm",
    support: "Support",
    content: "Hilfe, Neuigkeiten und Netzwerk",
    mails: "E-Mails",
    automation: "Automatisierung",
    projects: "Projekte",
    books: "Buchhaltung",
    einvoicing: "E-Rechnungen",
  },
  setting: {
    companyName: { label: "Name des Unternehmens", help: "Steht auf Rechnungen, in E-Mails und oben auf jeder Seite." },
    companyEmail: {
      label: "E-Mail-Adresse des Unternehmens",
      help: "Hier kommen Antworten der Kundschaft an, und Hinweise für das Team, die sonst niemand bekäme.",
    },
    companyAddress: {
      label: "Adresse des Unternehmens",
      help: "Steht zeilenweise auf Rechnungen und am Ende jeder E-Mail. Adressen in seinem Land werden ohne den Namen des Landes geschrieben.",
    },
    companyTaxId: {
      label: "Steuernummer",
      help: "Steht auf Rechnungen. Lassen Sie das Feld leer, wenn Sie keine haben.",
    },
    language: {
      label: "Standardsprache",
      help: "Gilt, wenn es eine Seite nicht in der gewünschten Sprache gibt, für Texte ohne Übersetzung und für das Protokoll.",
    },
    footerLinks: {
      label: "Links am Ende jeder Seite",
      help: "Zum Beispiel ein Impressum, wo es gesetzlich vorgeschrieben ist.",
    },
    timeZone: { label: "Zeitzone", help: "Bestimmt, wann ein Tag beginnt und wann etwas fällig ist." },
    termsUrl: {
      label: "Geschäftsbedingungen",
      help: "Adresse der Seite, deren Inhalt bei einer Bestellung zugestimmt wird.",
    },
    privacyUrl: {
      label: "Adresse Ihrer Datenschutzerklärung",
      help: "Steht am Fuß jeder Seite und überall, wo Besuchende um ihre Einwilligung gebeten werden.",
    },
    brandColor: {
      label: "Farbe",
      help: "Alle anderen Farben der Seiten und E-Mails ergeben sich daraus, sodass alles bei Tag und bei Nacht lesbar ist.",
    },
    brandPalette: {
      label: "Farbtöne",
      help: "Wie die anderen Farben daraus entstehen.",
    },
    brandCorners: {
      label: "Ecken",
      help: "Von Knöpfen, Karten und Feldern.",
    },
    ownStyles: {
      label: "Eigenes Stylesheet",
      help: "CSS für die Seiten der Kundschaft, das das letzte Wort hat. Das Team bekommt es nie, ein Fehler sperrt also niemanden aus.",
    },
    startHeadline: {
      label: "Überschrift",
      help: "Ohne sie werden Besuchende im Namen Ihres Unternehmens begrüßt.",
    },
    startText: {
      label: "Text",
      help: "Was Sie als Erstes sagen möchten.",
    },
    startParts: {
      label: "Was die Seite enthält",
      help: "Von oben nach unten.",
    },
    startPanels: {
      label: "Ihre Kästen",
      help: "Etwa warum man zu Ihnen kommen sollte, auf Wunsch jeweils mit einem Link.",
    },
    menu: {
      label: "Menü",
      help: "Was alle oben auf den Seiten sehen, in dieser Reihenfolge.",
    },
    socialAccounts: {
      label: "Ihre Konten in Netzwerken",
      help: "Jedes steht als Zeichen am Fuß jeder Seite.",
    },
    pageHeader: {
      label: "Text über jeder Seite",
      help: "Für Kundschaft und Besuchende, etwa ein Hinweis auf ein Angebot.",
    },
    pageFooter: {
      label: "Text unter jeder Seite",
      help: "Über den Links am Fuß.",
    },
    indexed: {
      label: "Suchmaschinen dürfen die Seiten aufnehmen",
      help: "Nur die, die jeder lesen kann. wsctl erstellt dafür eine Übersicht für Suchmaschinen.",
    },
    statistics: {
      label: "Statistik",
      help: "Ein Dienst, der Besuche zählt. wsctl schreibt das Skript dafür und meldet jede bezahlte Bestellung, ohne zu sagen, wer bestellt hat.",
    },
    statisticsAsks: {
      label: "Besucher zuerst fragen",
      help: "Gezählt wird nur, wer zustimmt. Lassen Sie es eingeschaltet, sofern der Dienst dort, wo Ihre Kunden leben, keine Einwilligung braucht.",
    },
    ownScript: {
      label: "Ein Skript eines anderen Anbieters",
      help: "Zum Beispiel das eines Chats. Es läuft auf den Seiten für Kunden, nie auf denen des Teams.",
    },
    websites: {
      label: "Ihre Websites",
      help: "Zum Beispiel https://example.com, eine pro Zeile. Ihre Seiten dürfen Preise aus dem Shop zeigen.",
    },
    maintenance: {
      label: "Seiten für die Kundschaft schließen",
      help: "Wer als Teammitglied angemeldet ist, sieht sie weiter. API, Mails, Aufgaben und Zahlungen laufen weiter.",
    },
    maintenanceText: {
      label: "Was die Seiten dann sagen",
      help: "Ohne Text bittet wsctl, später wiederzukommen.",
    },
    maintenanceUrl: {
      label: "Alle woandershin schicken",
      help: "Eine Adresse, etwa die Ihrer Statusseite. Den Text sieht dann niemand.",
    },
    documentPaper: {
      label: "Papier",
      help: "Für Rechnungen und Angebote als PDF.",
    },
    documentLogoWidth: {
      label: "Breite des Logos",
      help: "In Millimetern, von 10 bis 120. Ein Logo, das höher als 30 würde, wird schmaler.",
    },
    documentHeader: {
      label: "Text oben",
      help: "Neben dem Logo, auf der ersten Seite.",
    },
    documentFooter: {
      label: "Text unten",
      help: "Auf jeder Seite, höchstens acht Zeilen. Etwa die gesetzlichen Angaben auf Geschäftsbriefen.",
    },
    payTo: {
      label: "Zahlbar an",
      help: "Zum Beispiel Ihre Bankverbindung. Steht auf Rechnungen, die noch nicht bezahlt sind.",
    },
    documentFileName: {
      label: "Name der Datei",
      help: "{{number}} muss vorkommen. Möglich sind auch {{title}}, {{date}} und {{company}}.",
    },
    mailsCarryDocuments: {
      label: "E-Mails enthalten das PDF",
      help: "Sonst führen sie nur zur Seite mit der Rechnung oder dem Angebot.",
    },

    invoiceNumbers: {
      label: "Rechnungsnummern",
      help: "{NUMBER} steht für eine fortlaufende Nummer ohne Lücken, {YEAR}, {MONTH} und {DAY} für den Tag der Rechnung.",
    },
    proformaNumbers: {
      label: "Proformarechnungen",
      help: "Wenn eingeschaltet, erhält Ihre Kundschaft zunächst eine Proformarechnung mit eigener Nummer. Mit der Zahlung wird daraus eine Rechnung mit der nächsten Rechnungsnummer und dem Datum der Zahlung.",
    },
    creditNoteNumbers: {
      label: "Nummern der Rechnungskorrekturen",
      help: "Eine Rechnungskorrektur nimmt eine Rechnung ganz oder teilweise zurück. Ausgestellte Rechnungen selbst ändern sich nie.",
    },
    debitNoteNumbers: {
      label: "Nummern der Nachbelastungen",
      help: "Eine Nachbelastung fügt einer Rechnung etwas hinzu, etwa eine Mahngebühr.",
    },
    invoiceDaysBefore: { label: "Verlängerungen berechnen", help: "Damit Zeit bleibt, sie zu bezahlen." },
    billOnRegistrationDay: {
      label: "Am Tag der Registrierung abrechnen",
      help: "Alle bezahlen ihre Dienste an dem Tag des Monats, an dem sie sich registriert haben. Das geht dem Abrechnungstag eines Produkts vor und gilt nicht für Domains und Zusatzleistungen.",
    },
    renewAhead: {
      label: "Vorzeitige Verlängerung",
      help: "Kundinnen und Kunden können den nächsten Zeitraum eines Dienstes bezahlen, bevor die Rechnung dafür kommt. Das geht nicht, solange eine Rechnung für den Dienst offen oder seine Kündigung beantragt ist.",
    },
    renewAheadDays: {
      label: "Wie früh verlängert werden kann",
      help: "Für jeden Abrechnungszeitraum. 0 bedeutet, dass Dienste mit diesem Zeitraum nicht vorzeitig verlängert werden können. Ein Produkt kann eigene Grenzen haben.",
    },
    invoiceDaysFor: {
      label: "Rechnung im Voraus je Zeitraum",
      help: "Lassen Sie ein Feld leer, damit die Zahl der Tage oben gilt. Wer jährlich zahlt, möchte oft mehr Zeit haben.",
    },
    onlyOneUnpaid: {
      label: "Nur eine unbezahlte Rechnung",
      help: "Ein Dienst wird nicht erneut in Rechnung gestellt, solange eine frühere Rechnung dafür unbezahlt ist. Versäumte Zeiträume folgen danach einzeln, einer pro Tag. Andernfalls wird jeder Zeitraum zu seiner Zeit in Rechnung gestellt.",
    },
    remindDaysBefore: {
      label: "Vor der Fälligkeit erinnern",
      help: "Eine E-Mail erinnert an eine Rechnung, die noch offen ist.",
    },
    overdueNoticeDays: {
      label: "Mahnungen",
      help: "An jedem dieser Tage, zum Beispiel 1, 3 und 7, wird gemahnt. Ohne Tage wird nichts gesendet.",
    },
    applyCredit: {
      label: "Mit Guthaben bezahlen",
      help: "Neue Rechnungen werden aus dem Guthaben des Kundenkontos bezahlt, soweit es reicht.",
    },
    creditMinimum: {
      label: "Guthaben: kleinster Betrag",
      help: "So viel müssen Kunden mindestens auf einmal aufladen, in der Standardwährung. Leer lassen für keine Grenze.",
    },
    creditMaximum: {
      label: "Guthaben: größter Betrag",
      help: "So viel können Kunden höchstens auf einmal aufladen, in der Standardwährung. Leer lassen für keine Grenze.",
    },
    creditLimit: {
      label: "Guthaben: Höchststand beim Aufladen",
      help: "Kunden können Guthaben nur bis zu diesem Stand aufladen. Erstattungen und Überzahlungen zählen mit, werden aber nie abgelehnt. Leer lassen für keine Grenze.",
    },
    creditNeedsOrder: {
      label: "Guthaben nur mit aktiver Bestellung aufladen lassen",
      help: "So kann niemand, den Sie nicht kennen, gestohlene Karten damit ausprobieren.",
    },
    groupLines: {
      label: "Gleiche Posten zusammenfassen",
      help: "Auf einer Rechnung steht „5 × Webhosting“ statt fünf einzelner Posten. Für Kunden und Gruppen lässt es sich abschalten.",
    },
    jointPayments: {
      label: "Mehrere Rechnungen gemeinsam bezahlen lassen",
      help: "Offene Rechnungen lassen sich auswählen und in einer Summe bezahlen. Jede Rechnung bleibt bestehen und erhält ihren Anteil. Ihr Team kann das in jedem Fall anbieten.",
    },
    chargeDaysBefore: { label: "Hinterlegte Zahlungsmittel belasten", help: "Bei 0 geschieht das am Fälligkeitstag." },
    chargeAgain: {
      label: "Nach einer Ablehnung erneut abbuchen",
      help: "Gezählt ab dem ersten Versuch. Zahlungsanbieter zählen abgelehnte Versuche, deshalb wird nicht jeden Tag abgebucht.",
    },
    gatewayChoice: {
      label: "Kundschaft darf für eine Rechnung einen anderen Zahlungsanbieter wählen",
      help: "Eine Rechnung eines Dienstes oder einer Bestellung wird über den dafür gewählten Anbieter bezahlt. Ist dies aus, zahlt die Kundschaft über diesen, und nur das Team kann ihn ändern.",
    },
    payMethodsRemovable: {
      label: "Kundschaft darf hinterlegte Zahlungsmittel entfernen",
      help: "Sonst kann nur das Team sie entfernen, damit Verlängerungen wie vereinbart abgebucht werden. Weitere hinzufügen und wählen, welches belastet wird, kann die Kundschaft immer.",
    },
    endingNoticeDay: {
      label: "Kundschaft informieren, deren Karte diesen Monat abläuft",
      help: "Mit einer E-Mail je Karte, an diesem Tag des Monats.",
    },
    keepExpiredMethods: {
      label: "Abgelaufene Karten behalten",
      help: "Sonst wird eine Karte im Monat nach ihrem letzten entfernt, hier und beim Zahlungsanbieter.",
    },
    lateFee: { label: "Mahngebühr berechnen", help: "Sie kommt einmal zu einer überfälligen Rechnung hinzu." },
    cancelInvoicesAfter: {
      label: "Unbezahlte Rechnungen stornieren",
      help: "Wenn nichts darauf bezahlt wurde. Rechnungen für Dienste und Domains, die es noch gibt, bleiben.",
    },

    suspendAfter: {
      label: "Unbezahlte Dienste sperren",
      help: "Ein gesperrter Dienst funktioniert nicht mehr und behält seine Daten.",
    },
    unsuspendWhenPaid: {
      label: "Nach Zahlung entsperren",
      help: "Ein wegen Zahlungsverzugs gesperrter Dienst wird entsperrt, sobald er bezahlt ist.",
    },
    terminateAfter: {
      label: "Dienste löschen, die unbezahlt bleiben",
      help: "Sie werden mit allen Daten gelöscht. Das muss später sein als die Sperre.",
    },
    cancelOrdersAfter: {
      label: "Bestellungen stornieren, die unbezahlt bleiben",
      help: "Andernfalls warten sie, bis sie bezahlt oder storniert werden.",
    },
    restAfter: {
      label: "Als inaktiv kennzeichnen (Tage)",
      help: "Wie viele Tage nach der letzten Anmeldung Kundinnen und Kunden als inaktiv gelten, für die nichts läuft und bei denen nichts offen ist. Mit einer Bestellung sind sie wieder aktiv. Leer lassen, um das dem Team zu überlassen.",
    },
    creditDowngrades: {
      label: "Guthaben bei kleinerem Tarif",
      help: "Beim Wechsel in einen günstigeren Tarif wird der Unterschied für die schon bezahlte Zeit als Guthaben gutgeschrieben.",
    },
    customerActions: {
      label: "Was Kunden mit ihren Maschinen tun dürfen",
      help: "Nur, wo das Panel der Maschine es kann. Eine Neuinstallation löscht alles darauf.",
    },
    handWork: {
      label: "Abteilung für Handarbeit",
      help: "Bei einem Produkt ohne Panel eröffnet wsctl dort eine Anfrage, wenn ein Dienst einzurichten, zu sperren, wieder freizugeben, zu löschen oder zu ändern ist, sofern das Personal es nicht selbst getan hat. Keine: Niemand wird benachrichtigt.",
    },
    accountNames: { label: "Wie Kontonamen entstehen", help: "Panels mit eigenen Grenzen können sie kürzen." },
    panelPasswordLength: {
      label: "Länge neuer Passwörter",
      help: "Für Konten an Panels. Sie enthalten Klein- und Großbuchstaben sowie Ziffern.",
    },
    panelPasswordSigns: {
      label: "Sonderzeichen in neuen Passwörtern",
      help: "Etwa ! oder %. Manche Panels und Programme der Kunden kommen damit schlecht zurecht.",
    },
    acceptPaidOrders: {
      label: "Bezahlte Bestellungen automatisch annehmen",
      help: "Andernfalls nimmt das Team jede Bestellung selbst an. Produkte, die nach der Annahme eingerichtet werden, warten darauf.",
    },
    checkNewCustomers: {
      label: "Bestellungen neuer Kundschaft prüfen",
      help: "Bestellungen von Konten ohne laufenden Dienst warten, bis das Team sie annimmt, auch wenn sie bezahlt sind. Vorher wird nichts eingerichtet oder registriert.",
    },
    afterOrder: {
      label: "Nach dem Bestellen anzeigen",
      help: "Was nach dem Bestellen zuerst erscheint. Zum Zahlungsanbieter geht es nur, wenn einer gewählt wurde, sonst zur Rechnung.",
    },
    mailFirstInvoice: {
      label: "Erste Rechnung per E-Mail senden",
      help: "Ob die Rechnung einer Bestellung auch per E-Mail kommt. Sonst steht sie auf ihrer Seite und in der Bestellbestätigung.",
    },
    firstInvoiceDays: {
      label: "Zeit zum Bezahlen einer Bestellung",
      help: "Wie viele Tage nach der Bestellung ihre Rechnung fällig ist.",
    },
    cancellation: {
      label: "Kündigung im Kundenkonto",
      help: "Dienste lassen sich im Kundenkonto kündigen, sofort oder zum Ende des bezahlten Zeitraums.",
    },
    panelLinks: {
      label: "Links in den Panels der Dienste",
      help: "cPanel zeigt sie in jedem Konto in dieser Reihenfolge an, und sie führen zu diesen Seiten hier. Wenn Links erlaubt sind, die Kunden anmelden, melden sie den Inhaber des Kontos an.",
    },

    taxes: { label: "Steuern berechnen", help: "Maßgeblich sind die Steuerregeln." },
    taxInclusive: {
      label: "Preise enthalten Steuern",
      help: "Wer keine Steuern zahlt, zahlt den Preis ohne die Steuer Ihres Landes. Andernfalls kommen Steuern zu den Preisen hinzu.",
    },
    taxCompound: {
      label: "Zweite Steuer auf die erste erheben",
      help: "Die zweite Steuer wird auf den Betrag einschließlich der ersten berechnet.",
    },
    taxPerLine: {
      label: "Steuern je Position runden",
      help: "Jede Steuer wird für jede Position gerundet und dann addiert. Andernfalls wird sie einmal für die ganze Rechnung gerundet.",
    },
    taxDomains: {
      label: "Domains besteuern",
      help: "Registrierungen, Transfers und Verlängerungen von Domains werden besteuert.",
    },
    taxLateFees: {
      label: "Mahngebühren besteuern",
      help: "Ob das nötig ist, hängt von dem Recht ab, das für Sie gilt.",
    },
    taxWrittenLines: {
      label: "Selbst geschriebene Positionen besteuern",
      help: "Ob eine Position, die Sie in eine Rechnung oder ein Angebot schreiben, zunächst als steuerpflichtig gilt. Sie können das bei jeder Position ändern.",
    },

    registration: {
      label: "Wer ein Konto anlegen kann",
      help: "Das Team kann immer Konten für die Kundschaft anlegen.",
    },
    verifyEmail: {
      label: "Bestätigte E-Mail-Adresse verlangen",
      help: "Bestellt werden kann erst, wenn der Link geöffnet wurde, der an die Adresse gesendet wurde.",
    },
    requiredFields: {
      label: "Was Kundinnen und Kunden angeben müssen",
      help: "Name und E-Mail-Adresse werden immer gebraucht. Aus der Adresse ergibt sich die Steuer.",
    },
    lockedFields: {
      label: "Was Kundinnen und Kunden nicht selbst ändern können",
      help: "Was noch leer ist, können sie ausfüllen. Danach ändert es nur noch das Team.",
    },
    askForConsent: {
      label: "Bei der Registrierung nach Neuigkeiten und Angeboten fragen",
      help: "Mit einem Kästchen zum Ankreuzen. Nur was jemand selbst ankreuzt, gilt als Einwilligung.",
    },
    consentText: {
      label: "Text neben dem Kästchen",
      help: "Schreiben Sie, was Sie schicken und wie oft. Ohne Angabe fragt wsctl mit eigenen Worten. Im Verlauf steht, welchem Text jemand zugestimmt hat.",
    },
    chooseMails: {
      label: "Kundinnen und Kunden wählen ihre E-Mails",
      help: "Wem ein Konto gehört, entscheidet, was zu Rechnungen, Diensten und allem Weiteren geschickt wird. Die E-Mails zu Domains bekommt immer jemand. Was Passwörter und die Anmeldung betrifft, geht immer hinaus.",
    },
    staffSecondStep: {
      label: "Vom Team die Anmeldung in zwei Schritten verlangen",
      help: "Wer sie noch nicht eingerichtet hat, auch Sie selbst, kann vorher nichts anderes tun. API-Schlüssel gelten weiter.",
    },
    customerSecondStep: {
      label: "Von der Kundschaft die Anmeldung in zwei Schritten verlangen",
      help: "Alle, die sich auf der Kundenseite anmelden, müssen sie einrichten, bevor sie in ein Konto kommen.",
    },
    passwordLength: {
      label: "Mindestlänge eines Passworts",
      help: "Von 12 bis 64 Zeichen. Das gilt für Passwörter, die ab jetzt gewählt werden.",
    },
    passwordHistory: {
      label: "Gesperrte frühere Passwörter",
      help: "Das jetzige zählt immer, dazu so viele davor. wsctl bewahrt nur ihre Hashes auf.",
    },
    askForLeaks: {
      label: "Bei Have I Been Pwned nach geleakten Passwörtern fragen",
      help: "Dort sind weit mehr bekannt als in der Liste, die wsctl mitbringt. Übermittelt werden nur die ersten fünf Zeichen eines Hashes, die sich viele Passwörter teilen, nie das Passwort. Kommt keine Antwort, gilt die eigene Liste.",
    },
    entryLinks: {
      label: "Links, die Kundinnen und Kunden anmelden",
      help: "Ein eigenes Programm, etwa ein Portal, kann über die API einen Link anfordern, mit dem jemand ohne Passwort hineinkommt. Kundinnen und Kunden können das ablehnen.",
    },
    phonePin: {
      label: "Telefon-PIN",
      help: "Kundinnen und Kunden sehen im Konto eine PIN, die sie am Telefon nennen. Das Team gibt sie auf der Seite der Person ein und erfährt nur, ob sie stimmt.",
    },
    staffReset: {
      label: "Das Team kann sich einen Link für ein neues Passwort schicken lassen",
      help: "Ohne das kommt niemand allein dadurch hinein, dass er ein Postfach lesen kann. Aus dem Team heraus oder auf der Kommandozeile lässt sich weiterhin ein Link erzeugen.",
    },
    blockStaffAfter: {
      label: "Fehlversuche des Teams bis zu einer Pause",
      help: "So viele Fehlversuche aus einem Netz innerhalb der Dauer einer Pause sind zu viele. Ohne Angabe gibt es keine Pause.",
    },
    blockStaffFor: {
      label: "Dauer der Pause (Minuten)",
      help: "So lange kann sich aus diesem Netz niemand beim Team anmelden.",
    },
    trustedNetworks: {
      label: "Netze, die nie gesperrt werden",
      help: "Eines pro Zeile, zum Beispiel das Ihres Büros. Sie kommen immer herein, was auch in der Liste der gesperrten Netze steht.",
    },

    projects: {
      label: "Projekte",
      help: "Das Team plant Arbeit für Kundenkonten in Projekten, mit Aufgaben, Arbeitszeit, Dateien und Nachrichten. Ausgeschaltet sieht niemand etwas davon.",
    },
    projectRate: {
      label: "Stundensatz",
      help: "Was eine Arbeitsstunde kostet, wenn Zeit abgerechnet wird und das Team keinen anderen Satz einträgt. Für Kundschaft in einer anderen Währung wird er umgerechnet.",
    },
    projectsShown: {
      label: "Kundschaft sieht ihre Projekte",
      help: "Sie sieht den Stand ihrer Projekte und die Teile, die Sie auswählen. Nachrichten, die das Team untereinander schreibt, sieht sie nie.",
    },
    affiliates: {
      label: "Partnerprogramm",
      help: "Wer einen eigenen Link weitergibt, erhält eine Provision auf Bestellungen, die darüber eingehen.",
    },
    commission: {
      label: "Provision",
      help: "Ein Anteil jeder Zahlung oder ein fester Betrag in der Standardwährung. Gilt für alle, die ab jetzt beitreten.",
    },
    commissionMaturesAfter: {
      label: "Wartezeit",
      help: "Erst danach kann eine Provision ausgezahlt werden, da es manchmal zu Erstattungen kommt.",
    },
    minimumPayout: {
      label: "Mindestauszahlung",
      help: "Ab welchem Stand in der Standardwährung Provisionen ausgezahlt werden können.",
    },

    closeTicketsAfter: {
      label: "Anfragen ohne Rückmeldung schließen",
      help: "Wenn auf eine Anfrage, deren Status auf die Kundschaft wartet, keine Rückmeldung kommt. Darüber geht eine E-Mail an die Kundschaft.",
    },
    ticketNumbers: {
      label: "Nummern der Anfragen",
      help: "{{code}} ist ein Code, den niemand erraten kann, und {{number}} zählt hoch. Dazu können {{year}}, {{month}}, {{day}}, Großbuchstaben, Ziffern und Bindestriche kommen, zum Beispiel HILFE-{{year}}-{{number}}. Bestehende Anfragen behalten ihre Nummer.",
    },
    keepPlaceInQueue: {
      label: "Platz in der Warteschlange behalten",
      help: "Wartende Anfragen stehen in der Reihenfolge der ersten unbeantworteten Nachricht. Wer noch einmal schreibt, rutscht nicht ans Ende. Sonst zählt die letzte Nachricht.",
    },
    latestMessageFirst: {
      label: "Neueste Nachricht zuerst",
      help: "Die neueste Nachricht einer Anfrage steht ganz oben, für das Team und für die Kundschaft. Sonst stehen die Nachrichten in der Reihenfolge, in der sie geschrieben wurden.",
    },
    reopenByMail: {
      label: "Eine E-Mail öffnet eine geschlossene Anfrage wieder",
      help: "Sonst wird die E-Mail abgewiesen, mit der Bitte, eine neue zu schreiben.",
    },
    copiesByMail: {
      label: "Kopien an alle, die eine E-Mail im Cc nennt",
      help: "Sie bekommen von da an alle Antworten in der Anfrage und können darin schreiben. Schalten Sie das nur ein, wenn Ihr Mailserver prüft, von wem eine Nachricht stammt.",
    },
    attachmentTypes: {
      label: "Erlaubte Dateitypen",
      help: "Endungen der Dateien, die an Anfragen angehängt werden können, zum Beispiel .pdf.",
    },
    attachmentMegabytes: {
      label: "Maximale Dateigröße",
      help: "Gilt für jede Datei, die an eine Anfrage angehängt wird.",
    },

    networkReaders: {
      label: "Wer den Netzwerkstatus sieht",
      help: "Was einen Server mit eigenen Diensten betrifft, erfährt die Kundschaft in jedem Fall in ihrem Konto.",
    },
    shareOn: {
      label: "Neuigkeiten teilen auf",
      help: "Unter jeder Neuigkeit steht ein Link zu diesen Netzwerken. Sie erfahren von Lesenden erst, wenn jemand ihm folgt.",
    },
    downloadMegabytes: {
      label: "Höchstgröße von Downloads",
      help: "Für Dateien, die das Team für Kunden bereitstellt. Der Webserver vor wsctl muss Anfragen dieser Größe durchlassen.",
    },
    sendMails: {
      label: "E-Mails senden",
      help: "Andernfalls schreibt wsctl sie nur ins Protokoll, zum Beispiel während Sie Ihre Kundschaft hierher umziehen.",
    },
    copyOfAll: {
      label: "Kopie aller E-Mails",
      help: "Jede E-Mail geht auch an diese Adresse, ohne dass es jemand sieht. Passwörter und Links, mit denen man in ein Konto kommt, fehlen darin.",
    },
    staffSender: {
      label: "Absender der E-Mails ans Team",
      help: "Andernfalls steht dort der Name Ihrer Firma.",
    },
    mailHeader: {
      label: "Über jeder E-Mail",
      help: "Steht über dem Text jeder E-Mail an Ihre Kundschaft. Adressen von Seiten werden zu Links.",
    },
    mailSignature: {
      label: "Signatur",
      help: "Steht in allen E-Mails anstelle von {{signature}}. Ohne Text ist es eine kurze Grußformel mit dem Namen Ihrer Firma.",
    },
    mailFooter: {
      label: "Unter jeder E-Mail",
      help: "Steht unter jeder E-Mail an Ihre Kundschaft, nach Name und Anschrift Ihrer Firma, zum Beispiel die Pflichtangaben für Geschäftsbriefe.",
    },
    dailyHour: {
      label: "Stunde der täglichen Aufgaben",
      help: "Verlängerungen, Erinnerungen, Sperren und Ähnliches laufen einmal am Tag ab dieser Stunde in Ihrer Zeitzone.",
    },
    ratesDaily: {
      label: "Täglich die Wechselkurse der Europäischen Zentralbank übernehmen",
      help: "Mit den täglichen Aufgaben. Sie veröffentlicht an Arbeitstagen etwa 30 Währungen. Die übrigen behalten den Kurs, den Sie eingeben.",
    },
    pricesFollowRates: {
      label: "Preise den Wechselkursen folgen lassen",
      help: "Immer wenn Kurse übernommen werden, werden die Preise in anderen Währungen aus denen in Ihrer Standardwährung neu berechnet: von Produkten, Zusatzleistungen, Optionen und Domains. Ein Preis, den es nur in einer anderen Währung gibt, bleibt, wie er ist.",
    },
    domainNoticesBefore: {
      label: "Hinweise vor dem Ablauf",
      help: "Wie viele Tage vor dem Ablauf einer Domain Kunde und Inhaber benachrichtigt werden, zum Beispiel 30 und 7. Für generische Domains verlangt die ICANN einen Hinweis etwa einen Monat und einen etwa eine Woche vorher.",
    },
    domainNoticesAfter: {
      label: "Hinweise nach dem Ablauf",
      help: "Wie viele Tage nach dem Ablauf einer Domain sie benachrichtigt werden, zum Beispiel 3. Für generische Domains verlangt die ICANN einen Hinweis innerhalb von 5 Tagen.",
    },
    domainsDueBefore: {
      label: "Domainverlängerungen sind fällig",
      help: "Bei 0 an dem Tag, an dem die Domain abläuft. Ein paar Tage früher schaffen Luft, denn eine zu spät verlängerte Domain kann mehr kosten oder verloren gehen.",
    },
    syncDomainsEvery: {
      label: "Domains prüfen alle",
      help: "Jede Domain wird mit den Angaben ihres Registrars verglichen.",
    },
    syncComingEvery: {
      label: "Erwartete Domains prüfen alle",
      help: "Dasselbe für Registrierungen und Transfers, die eine Weile dauern. Kunden erfahren es, sobald eine Domain da ist.",
    },
    followRegistrars: {
      label: "Angaben der Registrare übernehmen",
      help: "Kennt ein Registrar ein anderes Ablaufdatum, einen anderen Zustand oder andere Nameserver, gilt das auch hier. Andernfalls stehen die Abweichungen in einer Liste, und das Team entscheidet über jede.",
    },
    internationalNames: {
      label: "Namen in anderen Schriften verkaufen",
      help: "Zum Beispiel bücher.example oder 例え.example. Nur, wo der Registrar der Domainendung sie registriert; Kunden geben die Sprache des Namens an, da manche Registrierungsstellen sie wissen wollen.",
    },
    nameservers: {
      label: "Standard-Nameserver",
      help: "Für neue Domains, wenn bei der Bestellung keine angegeben werden. Ist das Feld leer, verwendet der Registrar seine eigenen.",
    },
    domainContact: {
      label: "Kontakt für alle Domains",
      help: "Wer sich für die Registrierungsstellen um Verwaltung, Technik und Rechnungen aller Domains kümmert. Ist niemand eingetragen, ist das der Inhaber der jeweiligen Domain.",
    },
    lateRenewals: {
      label: "Abgelaufene Domains lassen sich noch verlängern",
      help: "So lange, wie ihre Endung es vorsieht, und mit den Gebühren, die bei ihr stehen. Sonst ist eine Domain hier am Tag nach ihrem Ablauf verloren.",
    },
    customersRelease: {
      label: "Kundenkonten dürfen Domains übergeben",
      help: "Britische Domains gehen an das Tag eines anderen Registrars. Sonst kann das nur das Team.",
    },
    customersRemove: {
      label: "Kundenkonten dürfen Domains löschen",
      help: "Die Registrierungsstelle löscht die Domain vor ihrem Ablauf, sofern der Registrar das anbietet. Sonst kann das nur das Team veranlassen.",
    },
    premiumDomains: {
      label: "Premium-Namen verkaufen",
      help: "Für manche Namen verlangen Registrierungsstellen mehr als für andere. Im Shop steht dann, was Ihr Registrar verlangt, samt Ihrem Aufschlag, und die Namen lassen sich Jahr für Jahr bestellen und verlängern. Sonst wird darum gebeten, Ihnen zu schreiben.",
    },
    spotlight: {
      label: "Endungen, die zuerst kommen",
      help: "Eine pro Zeile, höchstens acht. Sie stehen bei jedem gesuchten Namen oben in den Ergebnissen, mit ihren Preisen.",
    },
    suggestions: {
      label: "Anzahl der Vorschläge",
      help: "Wie viele andere freie Namen bei einer Suche gezeigt werden. Mit 0 keine.",
    },
    suggestedExtensions: {
      label: "Endungen für Vorschläge",
      help: "Eine pro Zeile. Ist das Feld leer, sind es die ersten vier im Verkauf, bei denen wsctl sehen kann, was frei ist.",
    },
    keepModuleLogs: {
      label: "Modulprotokoll aufbewahren",
      help: "Aufrufe von Panels, Registraren und Zahlungsanbietern, fehlgeschlagene Aufgaben, Fehler von wsctl, gesendete Benachrichtigungen und die Tage der täglichen Arbeiten.",
    },
    deleteActivitiesAfter: {
      label: "Aktivitätsprotokoll löschen nach",
      help: "Mindestens 30 Tage. Was Kundschaft und Team davor getan haben, lässt sich nicht mehr nachsehen.",
    },
    deleteMailsAfter: {
      label: "Gesendete E-Mails löschen nach",
      help: "Mindestens 30 Tage. Sie verschwinden aus dem Protokoll und aus dem Kundenkonto.",
    },
    deleteAttachmentsAfter: {
      label: "Anhänge löschen nach",
      help: "Mindestens 30 Tage, gezählt ab der letzten Nachricht einer geschlossenen Anfrage. Die Nachrichten bleiben.",
    },
    deleteTicketsAfter: {
      label: "Geschlossene Anfragen löschen nach",
      help: "Mindestens 30 Tage, gezählt ab der letzten Nachricht. Nachrichten, Notizen und Anhänge werden mit gelöscht.",
    },
    eraseAccountsAfter: {
      label: "Inaktive und geschlossene Kundenkonten löschen",
      help: "Gezählt ab der letzten bezahlten Rechnung oder Zahlung. Ein Konto ohne jede Zahlung wird sofort gelöscht. Rechnungen, Rechnungskorrekturen und Zahlungen bleiben, wie es das Gesetz verlangt.",
    },
    eraseLoneUsers: {
      label: "Auch Personen löschen, die in keinem anderen Konto sind",
      help: "Wer sich nur bei diesem Konto anmeldet, wird mit gelöscht.",
    },
    keepIncomingMails: {
      label: "Empfangene E-Mails aufbewahren",
      help: "Was an die Abteilungen geschrieben wird. Was in einer Anfrage steht, bleibt dort.",
    },
    askForReleases: {
      label: "Bei GitHub nach neuen Versionen fragen",
      help: "Beim Start von wsctl und einmal am Tag. GitHub erfährt, von wo aus gefragt wird, und sonst nichts. Ohne dies zeigt die Übersicht nicht an, wenn eine neuere Version erschienen ist.",
    },
    watchServers: {
      label: "Server jede Minute prüfen",
      help: "Ob sie antworten und was ihre Statusadresse meldet, so wie es bei jedem Server unter „Server“ eingerichtet ist. Ohne dies wird kein Server gefragt.",
    },
    lookAtHostedDomains: {
      label: "Gehostete Domains täglich prüfen",
      help: "Wohin ihre Namen führen und welches Zertifikat ihre Websites zeigen. Ohne dies wird nichts gefragt, und was zuvor gesehen wurde, bleibt stehen.",
    },
    bookAccounts: {
      label: "Konten der Buchhaltung",
      help: "Wohin das Journal und DATEV jede Art von Geld buchen. Alle haben gleich viele Stellen, wie in Ihrem Kontenrahmen.",
    },
    datev: {
      label: "DATEV",
      help: "Die Nummern, unter denen Ihr Steuerberater Sie führt, und der Monat, in dem Ihr Wirtschaftsjahr beginnt.",
    },
    invoiceFormat: {
      label: "Was Kunden erhalten",
      help: "Sofern ein Konto nichts anderes wählt. Jedes Format kommt mit dem PDF.",
    },
    companyRegistration: {
      label: "Handelsregisternummer",
      help: "E-Rechnungen brauchen sie, wenn Ihr Unternehmen keine USt-IdNr. hat.",
    },
    invoiceContact: {
      label: "Ansprechperson für Rechnungen",
      help: "Eine Person oder Abteilung, an die sich Käufer wenden können. XRechnung braucht sie.",
    },
    invoicePhone: {
      label: "Telefon für Rechnungen",
      help: "XRechnung braucht es, zusammen mit der E-Mail-Adresse Ihres Unternehmens. Ohne + und Landesvorwahl gilt die Nummer so, wie sie am Ort Ihres Unternehmens gewählt wird.",
    },
    bankAccount: {
      label: "Bankkonto",
      help: "Die IBAN oder Kontonummer, auf die Kunden das Geld überweisen.",
    },
    bankCode: {
      label: "BIC",
      help: "Der Code Ihrer Bank, falls Überweisungen ihn brauchen.",
    },
    untaxedCategory: {
      label: "Positionen ohne Steuer",
      help: "Wie E-Rechnungen Positionen nennen, die Ihre Steuerregeln nicht besteuern.",
    },
    untaxedReason: {
      label: "Warum sie nicht besteuert werden",
      help: "Steht auf E-Rechnungen neben diesen Positionen, etwa das Gesetz, das sie befreit.",
    },
    peppolId: {
      label: "Peppol-ID",
      help: "Wo Ihr Unternehmen Dokumente über Peppol empfängt und von wo aus sie gesendet werden.",
    },
  },
  lookFile: {
    logo: {
      label: "Logo",
      help: "Oben auf jeder Seite anstelle des Namens. SVG, PNG oder JPEG.",
    },
    darkLogo: {
      label: "Logo auf dunklen Seiten",
      help: "Ohne dieses steht auch dort das andere.",
    },
    paperLogo: {
      label: "Logo in E-Mails und Dokumenten",
      help: "PNG oder JPEG, denn E-Mail-Programme zeigen kein SVG. Ohne dieses wird das Logo der Seiten verwendet, falls es eine solche Datei ist.",
    },
    icon: {
      label: "Symbol",
      help: "Im Tab des Browsers und für alle, die die Seiten als App installieren. Ein quadratisches SVG oder ein PNG mit mindestens 192 Pixeln. Ohne dieses ist es der erste Buchstabe Ihres Unternehmens.",
    },
    typeface: {
      label: "Schrift",
      help: "Eine Datei in WOFF2 für alle Seiten, am besten mit allen Schriftstärken. Fehlende Zeichen kommen aus einer anderen Schrift.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Überweisung",
  setting: {
    accessToken: "Zugriffstoken",
    account: "Konto",
    apiKey: "API-Schlüssel",
    apiLoginId: "API-Login-ID",
    apiUser: "API-Benutzername",
    bridge: "Netzwerkbrücke",
    clientId: "Client-ID",
    clientSecret: "Client-Secret",
    clientIp: "IP-Adresse dieses Servers",
    clone: "Zu klonende virtuelle Maschine",
    cloudInit: "cloud-init verwenden",
    allocations: "Zusätzliche Ports",
    backups: "Sicherungen",
    cpuPercent: "CPU (%)",
    databases: "Datenbanken",
    diskMegabytes: "Festplatte (MB)",
    dockerImage: "Docker-Image",
    eggId: "Egg-ID",
    environment: "Variablen",
    io: "Block-I/O-Gewichtung",
    startup: "Startbefehl",
    swapMegabytes: "Swap (MB)",
    cores: "CPU-Kerne",
    currency: "Währung",
    customerId: "Kundennummer",
    dedicatedIp: "Eigene IP-Adresse",
    diskGigabytes: "Festplatte (GB)",
    guest: "Art des Gasts",
    instructions: "Zahlungshinweise",
    ip: "IP-Adresse",
    image: "Image",
    ips: "IPv4-Adressen",
    keepDns: "DNS-Zone behalten",
    keepMethods: "Zahlungsmittel für Verlängerungen hinterlegen",
    location: "Standort",
    locationId: "Standort-ID",
    memoryMegabytes: "Arbeitsspeicher (MB)",
    node: "Knoten",
    nodeGroup: "Knotengruppen-ID",
    osId: "Betriebssystem-ID",
    osTemplate: "Betriebssystem-Vorlage",
    package: "Paket",
    plan: "Serviceplan",
    planId: "Plan-ID",
    planName: "Name des Plans",
    projectId: "Projekt-ID",
    publishableKey: "Veröffentlichbarer Schlüssel",
    serverType: "Servertyp",
    reseller: "Reseller-Konto",
    resellerAccounts: "Konten des Resellers",
    resellerDiskGigabytes: "Speicherplatz des Resellers in GB",
    resellerTrafficGigabytes: "Datenverkehr des Resellers in GB",
    oversell: "Überverkauf",
    resellerId: "Reseller-ID",
    sandbox: "Testumgebung",
    secret: "Secret",
    secretKey: "Geheimer Schlüssel",
    serverId: "Server-ID",
    start: "Nach dem Erstellen starten",
    storage: "Speicherort",
    template: "Container-Vorlage",
    virtualization: "Virtualisierung",
    transactionKey: "Transaction Key",
    webhookId: "Webhook-ID",
    webhookSecret: "Signaturschlüssel des Webhooks",
  },
  help: {
    "authorizenet.apiLoginId":
      "Im Merchant Interface unter Account › Settings › API Credentials and Keys, zusammen mit einem neuen Transaction Key.",
    "authorizenet.currency":
      "Die eine Währung Ihres Kontos bei Authorize.net. Rechnungen in anderen Währungen lassen sich damit nur bezahlen, wenn die Zahlungsart sie umrechnet.",
    "authorizenet.keepMethods":
      "Gespeicherte Karten und Bankkonten werden in Kundenprofilen bei Authorize.net aufbewahrt, und Verlängerungen werden dann automatisch abgebucht.",
    "authorizenet.sandbox": "Verwendet apitest.authorize.net, wofür ein eigenes Konto nötig ist.",
    "banktransfer.instructions":
      "Bank, Name des Kontos, IBAN oder Kontonummer und was sonst für die Überweisung nötig ist.",
    "cpanel.dedicatedIp": "Jedes Konto erhält eine freie IP-Adresse des Servers.",
    "cpanel.keepDns": "Wenn das Konto gelöscht wird, bleibt seine Domain im DNS des Servers, etwa für E-Mail anderswo.",
    "cpanel.oversell":
      "Der Reseller darf seinen Kunden mehr Speicherplatz und Datenverkehr geben, als er selbst hat. Nur mit Grenzen für beides.",
    "cpanel.package":
      "Name des Pakets in WHM, gegebenenfalls mit dem Präfix des Reseller-Kontos, zum Beispiel reseller_basic.",
    "cpanel.reseller": "Das Konto kann eigene Konten anlegen und verwalten.",
    "einvoicebe.apiKey":
      "In e-invoice.be unter API settings des Unternehmens. Mit dem Schlüssel eines Sandbox-Unternehmens geht jedes Dokument per E-Mail an das Unternehmen statt über Peppol.",
    "directadmin.ip": "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden.",
    "directadmin.reseller":
      "Das Konto kann eigene Konten anlegen und verwalten. Das Paket ist dann ein Reseller-Paket, und die IP-Adresse bleibt leer.",
    "enhance.plan": "Name eines Hosting-Plans Ihrer Organisation in Enhance. Er enthält alle Limits des Abonnements.",
    "gocardless.accessToken": "Ein Zugriffstoken von GoCardless mit Lese- und Schreibzugriff.",
    "gocardless.sandbox": "Verwendet api-sandbox.gocardless.com, wofür ein eigenes Konto nötig ist.",
    "gocardless.webhookSecret":
      "Legen Sie bei GoCardless einen Webhook-Endpunkt mit der Adresse von oben an. Kopieren Sie dann sein Secret.",
    "hestiacp.ip": "Lassen Sie das Feld leer, damit HestiaCP die Adresse wählt.",
    "hestiacp.package": "Name eines Pakets in HestiaCP. Es enthält alle Limits des Kontos.",
    "hetzner.image": "Das Image, aus dem Maschinen erstellt und neu installiert werden, etwa ubuntu-24.04.",
    "hetzner.location": "Wo Maschinen erstellt werden, etwa nbg1.",
    "hetzner.serverType":
      "Etwa cpx22. Eine Maschine erhält davon ihre Kerne, ihren Arbeitsspeicher und ihre Festplatte.",
    "hmrc.clientId":
      "Im Developer Hub von HMRC bei Ihrer Anwendung, zusammen mit dem Secret. Sie braucht die API „Check a UK VAT number“, Version 2.",
    "hmrc.sandbox": "Verwendet test-api.service.hmrc.gov.uk, das nur erfundene Nummern kennt.",
    "interworx.ip": "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden.",
    "interworx.package": "Name eines SiteWorx-Pakets in NodeWorx. Seine Limits werden in das Konto übernommen.",
    "mollie.apiKey":
      "Im Mollie-Dashboard unter Developers › API keys. Ein Testschlüssel, der mit test_ beginnt, führt Zahlungen nur zum Ausprobieren aus.",
    "mollie.keepMethods":
      "Die erste Zahlung hinterlässt ein Mandat bei Mollie, über das Verlängerungen danach automatisch abgebucht werden. Mollie bietet dann nur die Zahlungsarten an, die es erneut belasten kann, und prüft eine Karte, die ohne Zahlung hinzugefügt wird, mit einer Zahlung über null.",
    "namecheap.account":
      "Das Konto, in dem Domains registriert werden. Lassen Sie das Feld leer, wenn es das des API-Benutzernamens ist.",
    "namecheap.apiKey": "In Ihrem Namecheap-Konto unter Profile > Tools > API Access.",
    "namecheap.clientIp":
      "Öffentliche IPv4-Adresse dieses Servers. Tragen Sie sie auch unter API Access in die Whitelist ein.",
    "namecheap.sandbox": "Verwendet sandbox.namecheap.com, wofür ein eigenes Konto nötig ist.",
    "namesilo.apiKey":
      "In Ihrem NameSilo-Konto unter API Manager. Beschränken Sie den Schlüssel auf die IP-Adresse dieses Servers.",
    "namesilo.sandbox": "Verwendet ote.namesilo.com, wofür ein eigener API-Schlüssel nötig ist.",
    "paypal.keepMethods":
      "PayPal-Konten, die Kunden freigeben, werden bei PayPal aufbewahrt, und ihre Verlängerungen werden dann automatisch belastet. PayPal muss der App erlauben, Zahlungsmittel zu speichern.",
    "paypal.clientId": "Im PayPal Developer Dashboard unter Apps & Credentials, zusammen mit dem Secret.",
    "paypal.webhookId":
      "Legen Sie in derselben App einen Webhook mit der Adresse und den Ereignissen von oben an. Kopieren Sie dann seine ID.",
    "plesk.ip": "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden.",
    "plesk.reseller":
      "Das Konto kann eigene Kunden anlegen und verwalten. Der Serviceplan ist dann ein Reseller-Plan, und die IP-Adresse bleibt leer.",
    "proxmox.clone": "Die ID der Vorlage, aus der neue Maschinen geklont werden.",
    "proxmox.cloudInit":
      "Nur, wenn die Vorlage ein cloud-init-Laufwerk hat. Damit werden Benutzername und Passwort gesetzt.",
    "proxmox.template": "Das Volume der Vorlage, zum Beispiel local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "pterodactyl.cpuPercent": "100 je Kern. 0 hebt die Grenze auf.",
    "pterodactyl.diskMegabytes": "0 hebt die Grenze auf.",
    "pterodactyl.environment": 'Die Variablen des Eggs als JSON-Objekt, etwa {"SERVER_JARFILE": "server.jar"}.',
    "pterodactyl.io": "Zwischen 10 und 1000.",
    "pterodactyl.locationId": "Pterodactyl wählt dort einen Node und freie Ports darauf.",
    "pterodactyl.swapMegabytes": "-1 hebt die Grenze auf, 0 schaltet Swap ab.",
    "resellerclub.apiKey":
      "Im Control Panel von ResellerClub unter Settings > API. Geben Sie dort auch die IP-Adresse dieses Servers frei.",
    "resellerclub.customerId": "Das Kundenkonto bei ResellerClub, unter dem alle Domains registriert werden.",
    "resellerclub.resellerId": "Steht in Ihrem Profil im Control Panel von ResellerClub.",
    "resellerclub.sandbox": "Verwendet test.httpapi.com, wofür ein Demokonto nötig ist.",
    "solusvm1.node": "Der Name des Knotens, auf dem Maschinen erstellt werden. Für eine Knotengruppe leer lassen.",
    "solusvm1.nodeGroup": "Ist kein Knoten genannt, wählt SolusVM einen aus dieser Gruppe.",
    "solusvm1.osTemplate":
      "Der Dateiname der Vorlage ohne Endung, zum Beispiel centos-7-x86_64. Daraus werden Maschinen erstellt und neu installiert.",
    "solusvm1.planName": "Der Name des Plans in SolusVM. Eine Maschine erhält daraus ihre Ressourcen.",
    "solusvm2.osId": "Das Betriebssystem-Image, aus dem Maschinen erstellt und neu installiert werden.",
    "solusvm2.projectId":
      "Ein Projekt des Benutzerkontos, dessen Token wsctl verwendet. Alle Maschinen werden darin erstellt.",
    "stripe.keepMethods":
      "Karten und Bankkonten, mit denen die Kundschaft bezahlt, werden bei Stripe hinterlegt. Verlängerungen werden dann automatisch abgebucht.",
    "stripe.publishableKey":
      "Neben dem geheimen Schlüssel, beginnt mit pk_. Damit bezahlt die Kundschaft in einem Formular von Stripe auf Ihren Seiten, mit allem, was Stripe für den Betrag und das jeweilige Land anbietet. Ohne ihn wird auf einer Seite von Stripe bezahlt.",
    "stripe.secretKey": "Im Stripe-Dashboard unter Developers > API keys. Er beginnt mit sk_ oder rk_.",
    "stripe.webhookSecret":
      "Legen Sie im Stripe-Dashboard einen Webhook-Endpunkt mit der Adresse und den Ereignissen von oben an. Kopieren Sie dann seinen Signaturschlüssel, der mit whsec_ beginnt.",
    "virtualizor.cores": "Lassen Sie das Feld leer, um den Wert des Plans zu übernehmen.",
    "virtualizor.memoryMegabytes": "Lassen Sie das Feld leer, um den Wert des Plans zu übernehmen.",
    "virtualizor.osId": "Die Betriebssystemvorlage, aus der Maschinen erstellt und neu installiert werden.",
    "virtualizor.planId": "Der Plan in Virtualizor. Eine Maschine erhält daraus alles, was das Produkt nicht festlegt.",
    "virtualizor.serverId": "Der Server, auf dem Maschinen erstellt werden. Der Master hat die 0.",
    "virtualmin.plan":
      "Name eines Kontoplans (Account Plan) in Virtualmin. Ein neuer Server erhält seine Funktionen und Limits, eine Änderung nur seine Limits.",
  },
  guest: {
    lxc: "Container (LXC)",
    qemu: "Virtuelle Maschine (QEMU)",
    openvz: "OpenVZ",
    xen: "Xen",
    "xen hvm": "Xen HVM",
    kvm: "KVM",
  },
  limit: {
    disk: "Speicherplatz (GB)",
    traffic: "Datenverkehr pro Monat (GB)",
    domains: "Domains",
    subdomains: "Subdomains",
    parkedDomains: "Geparkte Domains",
    mailboxes: "Postfächer",
    forwarders: "Weiterleitungen",
    mailingLists: "Mailinglisten",
    autoresponders: "Autoresponder",
    databases: "Datenbanken",
    ftpAccounts: "FTP-Konten",
    anonymousFtp: "Anonymes FTP (1 oder 0)",
    cgi: "CGI-Skripte (1 oder 0)",
    php: "PHP (1 oder 0)",
    shell: "Shell-Zugang (1 oder 0)",
    cron: "Cronjobs (1 oder 0)",
    ssl: "SSL (1 oder 0)",
    spamFilter: "Spamfilter (1 oder 0)",
    dnsControl: "DNS-Einträge (1 oder 0)",
    systemInfo: "Systeminformationen (1 oder 0)",
  },
  addons: "Add-on-Tarif",
};
