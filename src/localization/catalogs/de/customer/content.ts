import type { CustomerTexts } from "../../en/customer/index.ts";

export const content: CustomerTexts["content"] = {
  news: {
    empty: "Es gibt noch keine Neuigkeiten.",
    all: "Alle Neuigkeiten",
    archive: "Nach Monaten",
    share: "Teilen",
    feed: "Newsfeed",
  },
  help: {
    search: "Wonach suchen Sie?",
    empty: "Es gibt noch keine Artikel.",
    found: (search) => `Ergebnisse für „${search}“`,
    nothing: "Nichts gefunden. Vielleicht helfen andere Wörter weiter.",
    all: "Alle Themen",
    path: "Wo Sie sind",
    changed: "Zuletzt geändert",
    useful: "War das hilfreich?",
    thanks: "Vielen Dank für Ihre Rückmeldung.",
    sorry: "Das tut uns leid. Fragen Sie uns, wir helfen Ihnen gern.",
    ask: "Nicht gefunden, was Sie brauchen?",
    files: "Dateien",
    elsewhere: "auf einer anderen Website",
    tags: "Schlagwörter",
    related: "Verwandte Artikel",
    tagged: (tag) => `Artikel mit dem Schlagwort „${tag}“`,
    votes: (useful, all) => `Hat ${useful} von ${all} Lesenden geholfen.`,
  },
  status: {
    kind: "Art",
    calm: "Es sind keine Störungen bekannt.",
    current: "Jetzt und demnächst",
    past: "Früher",
    begin: "Beginn",
    end: "Ende",
  },
};
