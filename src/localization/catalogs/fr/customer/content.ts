import { Array } from "effect";

import { pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("fr");

export const content: CustomerTexts["content"] = {
  news: {
    empty: "Aucune actualité",
    all: "Toutes",
    archive: "Par mois",
    share: "Partager",
    feed: "Flux d’actualités",
  },
  help: {
    search: "Rechercher",
    topics: "Catégories",
    all: (count) => `Tout (${count})`,
    sum: (articles, files) =>
      Array.join(
        [
          plural(articles, {
            one: `${articles.text} article`,
            many: `${articles.text} d’articles`,
            other: `${articles.text} articles`,
          }),
          plural(files, {
            one: `${files.text} fichier`,
            many: `${files.text} de fichiers`,
            other: `${files.text} fichiers`,
          }),
        ],
        ", ",
      ),
    empty: "Aucun article",
    mostRead: "Les plus lus",
    name: "Nom",
    sort: "Type",
    category: "Catégorie",
    changed: "Mise à jour",
    views: "Lectures",
    size: "Taille",
    kind: {
      article: "Article",
      articles: "Articles",
      file: "Fichier",
      files: "Fichiers",
      ticket: "Demande",
      tickets: "Demandes",
    },
    fileOf: (size) => `Fichier, ${size}`,
    elsewhere: "sur un autre site",
    contents: "Sommaire",
    related: "Articles liés",
    tags: "Étiquettes",
    hours: {
      title: "Heures d’assistance",
      closed: "Fermé",
      always: "Jour et nuit",
      timeZone: "Fuseau horaire",
    },
    mail: {
      mailbox: "Boîte aux lettres",
      username: "Nom d’utilisateur",
      wholeAddress: "L’adresse e-mail complète",
      incomingServer: "Serveur de réception",
      incomingPort: "Port de réception",
      outgoingServer: "Serveur d’envoi",
      outgoingPort: "Port d’envoi",
      anyServer: "Le serveur du site",
      port: (number) => `${number}, SSL/TLS`,
    },
  },
  status: {
    kind: "Type",
    calm: "Aucun incident",
    trouble: "Incidents et maintenance",
    current: "En ce moment",
    planned: "À venir",
    past: "Précédemment",
    begin: "Début",
    end: "Fin",
    servers: "Serveurs",
    server: "Serveur",
    answers: "Disponible",
    silent: "Indisponible",
    since: (moment: string) => `depuis le ${moment}`,
    load: "Charge",
    running: "En service depuis",
    feed: "Flux de l’état du réseau",
    own: "Services concernés dans le compte",
  },
};
