import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Zum Inhalt",
    manual: "Handbuch (englisch)",
    demo: "Demo",
    source: "Quelltext",
    languages: "Sprache",
    license: "Freie Software unter der AGPL 3.0",
  },
  title: "wsctl: Abrechnung, Bereitstellung und Support für Webhoster",
  description:
    "Freie Software, die für Ihr Hosting Rechnungen schreibt, Server einrichtet, Domains verlängert und Anfragen annimmt. Alles davon lässt sich im Browser ausprobieren.",
  opening: {
    title: "Die Nachtschicht Ihres Hostings",
    about:
      "wsctl schreibt die Rechnungen, belastet die Karten, richtet Server ein, verlängert Domains und erinnert alle, die es vergessen haben. Am Morgen stimmen die Bücher auf den Cent.",
    tryIt: "Im Browser ausprobieren",
    read: "Handbuch lesen",
    promise: "Freie Software. Kein Lizenzschlüssel, kein Preis pro Konto, und nichts telefoniert nach Hause.",
  },
  night: {
    title: (day) => `Die Nacht auf den ${day}`,
    invoices: "Rechnungen für anstehende Verlängerungen",
    payments: "Karten belastet, Belege verschickt",
    reminders: "Freundliche Erinnerungen an Vergessliche",
    suspended: "Dienste gesperrt, eine Woche überfällig",
    reactivated: "Doch noch bezahlt, sofort wieder online",
    domains: "Domains beim Registrar verlängert",
    orders: "Neue Bestellungen eingerichtet, Passwörter verschickt",
    tickets: "E-Mails als Anfragen angenommen",
    byHand: "Von Hand erledigt",
    note: "Ein Beispiel. Ihre Zahlen sind andere, die letzte Zeile bleibt gleich.",
  },
  demo: {
    title: "Kein Verkaufsgespräch. Einfach öffnen.",
    about:
      "Die Demo ist kein Video und auch kein fremder Server. Das ganze wsctl läuft samt seiner PostgreSQL-Datenbank in Ihrem Browser. Seien Sie Kundschaft, seien Sie Team, lesen Sie die Mails. Drücken Sie dann „30 Tage später“, und ein Monat Geschäft vergeht in Sekunden.",
    open: "Demo öffnen",
    note: "Ohne Registrierung. Was Sie dort tun, bleibt auf Ihrem Computer.",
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
    servers: {
      name: "Server",
      about:
        "Konten bei cPanel & WHM, DirectAdmin, Plesk und Proxmox VE werden nach Ihren Regeln angelegt, gesperrt, entsperrt und gelöscht.",
    },
    domains: {
      name: "Domains",
      about:
        "Suche, Registrierung, Transfer und Verlängerung bei Namecheap, NameSilo und ResellerClub, mit Preisen je Endung.",
    },
    payments: {
      name: "Zahlungen",
      about: "Stripe, PayPal und Überweisung. Gespeicherte Karten zahlen am Tag der Fälligkeit von selbst.",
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
    api: {
      name: "API",
      about: "Was das Team auf den Seiten tut, kann auch Ihr eigenes Programm. Die Seiten benutzen dieselbe API.",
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
    pages: ({ text }) => `${text} pro Sekunde`,
    how: "Wie gemessen wurde, und was es nicht aussagt",
  },
  languages: {
    title: "In sieben Sprachen zu Hause",
    about:
      "Namen, Adressen, Daten, Beträge und Mehrzahlen richten sich nach denen, die sie lesen: auf Seiten, in E-Mails und in PDFs. Kein Land ist der Normalfall.",
    due: (sum, day) => `${sum}, fällig am ${day}`,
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
  missing: { title: "Hier ist nichts", about: "Die gesuchte Seite gibt es nicht oder nicht mehr." },
};
