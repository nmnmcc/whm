import { Array } from "effect";

import { pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("de");

export const content: CustomerTexts["content"] = {
  news: {
    empty: "Keine Neuigkeiten",
    all: "Alle",
    archive: "Nach Monaten",
    share: "Teilen",
    feed: "Newsfeed",
  },
  help: {
    search: "Suchen",
    topics: "Kategorien",
    all: (count) => `Alle ${count}`,
    sum: (articles, files) =>
      Array.join(
        [
          plural(articles, { one: `${articles.text} Artikel`, other: `${articles.text} Artikel` }),
          plural(files, { one: `${files.text} Datei`, other: `${files.text} Dateien` }),
        ],
        ", ",
      ),
    empty: "Keine Artikel",
    mostRead: "Am meisten gelesen",
    name: "Name",
    sort: "Art",
    category: "Kategorie",
    changed: "Aktualisiert",
    views: "Aufrufe",
    size: "Größe",
    kind: {
      article: "Artikel",
      articles: "Artikel",
      file: "Datei",
      files: "Dateien",
      ticket: "Anfrage",
      tickets: "Anfragen",
    },
    fileOf: (size) => `Datei, ${size}`,
    elsewhere: "auf einer anderen Website",
    contents: "Inhalt",
    related: "Verwandte Artikel",
    tags: "Schlagwörter",
    hours: {
      title: "Support-Zeiten",
      closed: "Geschlossen",
      always: "Rund um die Uhr",
      timeZone: "Zeitzone",
    },
    mail: {
      mailbox: "Postfach",
      username: "Benutzername",
      wholeAddress: "Die ganze E-Mail-Adresse",
      incomingServer: "Posteingangsserver",
      incomingPort: "Port für den Eingang",
      outgoingServer: "Postausgangsserver",
      outgoingPort: "Port für den Ausgang",
      anyServer: "Der Server der Website",
      port: (number) => `${number}, SSL/TLS`,
    },
  },
  status: {
    kind: "Art",
    calm: "Keine Störungen",
    trouble: "Störungen und Wartung",
    current: "Aktuell",
    planned: "Geplant",
    past: "Früher",
    begin: "Beginn",
    end: "Ende",
    servers: "Server",
    server: "Server",
    answers: "Erreichbar",
    silent: "Nicht erreichbar",
    since: (moment: string) => `seit ${moment}`,
    load: "Auslastung (Load)",
    running: "In Betrieb seit",
    feed: "Feed zum Netzwerkstatus",
    own: "Eigene Dienste betroffen",
  },
};
