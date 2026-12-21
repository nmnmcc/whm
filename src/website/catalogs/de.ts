import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Zum Inhalt",
    menu: "Menü",
    manual: "Handbuch (englisch)",
    demo: "Demo",
    source: "Quelltext",
    languages: "Sprache",
    license: "Freie Software unter der AGPL 3.0",
  },
  title: `${fullName}: Abrechnung, Bereitstellung und Support für Webhoster`,
  description: `${fullName} ist freie Software, die für Ihr Hosting Rechnungen schreibt, Server einrichtet, Domains verlängert und Anfragen annimmt. Alles davon lässt sich im Browser ausprobieren.`,
  opening: {
    kind: "Abrechnung, Bereitstellung und Support für Webhoster",
    title: "Die Nachtschicht Ihres Hostings",
    about:
      "wsctl schreibt die Rechnungen, belastet die Karten, richtet Server ein, verlängert Domains und erinnert alle, die es vergessen haben. Am Morgen stimmen die Bücher auf den Cent.",
    tryIt: "Im Browser ausprobieren",
    read: "Handbuch lesen",
    promise: "Freie Software. Kein Lizenzschlüssel, kein Preis pro Konto, und nichts telefoniert nach Hause.",
  },
  night: {
    title: "Während Sie schlafen",
    about: "Jede Nacht geht wsctl alle Konten, Domains und Rechnungen durch und erledigt, was ansteht.",
    invoices: "Rechnungen für anstehende Verlängerungen",
    payments: "Karten belastet, Belege verschickt",
    reminders: "Freundliche Erinnerungen an Vergessliche",
    suspended: "Dienste gesperrt, eine Woche überfällig",
    reactivated: "Doch noch bezahlt, sofort wieder online",
    domains: "Domains beim Registrar verlängert",
    orders: "Neue Bestellungen eingerichtet, Passwörter verschickt",
    tickets: "E-Mails als Anfragen angenommen",
    byHand: "Von Hand erledigt",
  },
  parts: {
    title: "Alles zwischen Bestellung und Verlängerung",
    billing: {
      name: "Abrechnung",
      about:
        "Rechnungen, Angebote, Guthaben, Erstattungen, Mahngebühren, anteilige Zeiträume und Steuern nach Land und Region, in beliebig vielen Währungen.",
    },
    store: {
      name: "Shop",
      about:
        "Produkte mit Optionen und Zusatzleistungen, Aktionen, Lagerbestand. Wechseln und kündigen kann Ihre Kundschaft selbst.",
    },
    taxes: {
      name: "Steuern",
      about:
        "Die Sätze der Europäischen Union halten sich selbst aktuell. Jede USt-IdNr. wird bei der Steuerbehörde geprüft. Und wo die Steuerschuld übergeht, steht es auf der Rechnung, in den Worten des Gesetzes und in der Sprache, die dort gelesen wird.",
    },
    servers: {
      name: "Server",
      about: "Konten bei Ihren Panels werden nach Ihren Regeln angelegt, gesperrt, entsperrt und gelöscht.",
    },
    domains: {
      name: "Domains",
      about: "Suche, Registrierung, Transfer und Verlängerung, mit eigenem Preis für jede Endung.",
    },
    payments: {
      name: "Zahlungen",
      about: "Gespeicherte Karten zahlen am Tag der Fälligkeit von selbst.",
      transfer: "Überweisung",
    },
    support: {
      name: "Support",
      about:
        "Anfragen im Web und per E-Mail, Abteilungen, Textbausteine, eine Wissensdatenbank und der Zustand Ihres Netzes.",
    },
    staff: {
      name: "Team",
      about: "Rollen, Anmeldung in zwei Schritten, Berichte und ein Protokoll, das weiß, wer was getan hat.",
    },
  },
  books: {
    title: "Falsche Zahlen kommen nicht hinein",
    about:
      "Die meiste Software prüft das Geld in ihrem Code und hofft, dass kein Weg vergessen wurde. Bei wsctl stehen die Regeln in der Datenbank selbst, und an ihr führt kein Weg vorbei.",
    refused: "PostgreSQL weist zurück",
    sum: "eine Rechnung, deren Summe nicht die ihrer Posten ist",
    final: "eine Änderung an einer bezahlten Rechnung",
    refund: "eine Erstattung über mehr, als bezahlt wurde",
    twice: "dieselbe Zahlung ein zweites Mal",
    balance: "ein Guthaben, das nicht die Summe seiner Buchungen ist",
    gap: "das Löschen einer ausgestellten Rechnung",
    end: "Auch dann, wenn jemand nachts um drei SQL von Hand schreibt.",
  },
  speed: {
    title: "So schnell, dass man zur Sicherheit neu lädt",
    about: (customers, invoices) =>
      `Fertige Seiten pro Sekunde auf einem einzigen Kern, mit ${customers} Kundenkonten und ${invoices} Rechnungen in der Datenbank.`,
    first: "Eine Rechnung, die noch niemand geöffnet hat",
    again: "Dieselbe Rechnung, noch einmal geöffnet",
    day: "Ein voller Tag: Seiten aller Art, während sich Rechnungen ändern",
    how: "Wie gemessen wurde, und die Grenzen",
  },
  api: {
    title: "Was sich anklicken lässt, lässt sich auch aufrufen",
    about: "Was das Team auf den Seiten tut, kann auch Ihr eigenes Programm. Die Seiten benutzen dieselbe API.",
    calls: ({ text }) => `${text} Aufrufe, ein Vertrag`,
    write: "Rechnung schreiben",
    issue: "Ausstellen",
    print: "Als PDF sichern",
    read: "Aufrufe nachschlagen",
  },
  languages: {
    title: "In sieben Sprachen zu Hause",
    about:
      "Namen, Adressen, Daten, Beträge und Mehrzahlen richten sich nach denen, die sie lesen: auf Seiten, in E-Mails und in PDFs. Kein Land ist der Normalfall.",
  },
  demo: {
    title: "Kein Verkaufsgespräch. Einfach öffnen.",
    about:
      "Die Demo ist kein Video und auch kein fremder Server. Das ganze wsctl läuft samt seiner PostgreSQL-Datenbank in Ihrem Browser.",
    shop: "Bestellen Sie etwas und bezahlen Sie es, mit einer Karte, die es nicht gibt.",
    office: "Beantworten Sie eine Anfrage, sehen Sie in die Bücher, ändern Sie jede Einstellung.",
    mails: "Lesen Sie, was wsctl schreibt, genau so, wie es ankommt.",
    time: "Lassen Sie einen Monat vergehen, und sehen Sie nach, wer bezahlt hat.",
    open: "Demo öffnen",
    note: "Ohne Registrierung. Was Sie dort tun, bleibt auf Ihrem Computer.",
  },
  freedom: {
    title: "Ihres, für immer",
    about:
      "wsctl ist freie Software. Lesen Sie es, ändern Sie es, betreiben Sie es für zehn Konten oder für eine Million. Es gibt keinen Lizenzserver, der Sie abschalten könnte, keine verschlüsselte Datei und keine Preisliste, die jeden Januar wächst.",
  },
  start: {
    title: "Fangen Sie heute Abend an",
    about: "Ein Programm, eine PostgreSQL-Datenbank, kein Redis, kein Cron.",
    young:
      "wsctl ist jung: Alles ist da und getestet, aber noch läuft es nirgends im Alltagsbetrieb. Sie könnten die Ersten sein.",
    install: "So wird es installiert",
    source: "Quelltext lesen",
  },
  pictures: {
    invoices: "Die Liste der Rechnungen, wie das Team sie sieht",
    report: "Die Einnahmen nach Monaten, wie das Team sie auf dem Telefon sieht",
    ticket: "Ein Gespräch mit der Kundschaft, wie das Team es sieht",
    store: "Der Shop",
    home: "Die Startseite eines Kundenkontos auf dem Telefon",
    invoice: "Eine Rechnung auf dem Telefon",
  },
  missing: { title: "Hier ist nichts", about: "Die gesuchte Seite gibt es nicht oder nicht mehr." },
};
