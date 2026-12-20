import type { CustomerTexts } from "../../en/customer/index.ts";

export const content: CustomerTexts["content"] = {
  news: {
    empty: "Il n’y a pas encore d’actualités.",
    all: "Toutes les actualités",
    archive: "Par mois",
    share: "Partager",
    feed: "Flux d’actualités",
  },
  help: {
    search: "Que cherchez-vous ?",
    empty: "Il n’y a pas encore d’articles.",
    found: (search) => `Résultats pour « ${search} »`,
    nothing: "Aucun résultat. Essayez peut-être avec d’autres mots.",
    all: "Tous les sujets",
    path: "Où vous êtes",
    changed: "Dernière modification",
    useful: "Cet article vous a-t-il été utile ?",
    thanks: "Merci de nous l’avoir dit.",
    sorry: "Nous en sommes désolés. Posez-nous votre question, nous vous aiderons volontiers.",
    ask: "Vous n’avez pas trouvé ce qu’il vous faut ?",
    files: "Fichiers",
    elsewhere: "sur un autre site",
    tags: "Étiquettes",
    related: "Articles liés",
    tagged: (tag) => `Articles avec l’étiquette « ${tag} »`,
    votes: (useful, all) => `Utile pour ${useful} personnes sur ${all}.`,
  },
  status: {
    kind: "Type",
    calm: "Aucun problème connu.",
    current: "En ce moment et à venir",
    past: "Précédemment",
    begin: "Début",
    end: "Fin",
  },
};
