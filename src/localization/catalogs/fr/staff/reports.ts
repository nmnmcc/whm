import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Argent",
    customers: "Clients et ventes",
    operations: "Exploitation et assistance",
  },
  find: "Rechercher un rapport",
  table: { name: "Rapport", value: "Valeur" },
  figures: {
    ways: (count) =>
      plural(count, {
        one: `${count.text} moyen de paiement`,
        many: `${count.text} de moyens de paiement`,
        other: `${count.text} moyens de paiement`,
      }),
    countries: (count) =>
      plural(count, { one: `${count.text} pays`, many: `${count.text} de pays`, other: `${count.text} pays` }),
    customers: (count) =>
      plural(count, { one: `${count.text} client`, many: `${count.text} de clients`, other: `${count.text} clients` }),
    services: (count) =>
      plural(count, {
        one: `${count.text} service`,
        many: `${count.text} de services`,
        other: `${count.text} services`,
      }),
    departures: (count) =>
      plural(count, { one: `${count.text} départ`, many: `${count.text} de départs`, other: `${count.text} départs` }),
    causes: (count) =>
      plural(count, { one: `${count.text} cause`, many: `${count.text} de causes`, other: `${count.text} causes` }),
    orders: (count) =>
      plural(count, {
        one: `${count.text} commande`,
        many: `${count.text} de commandes`,
        other: `${count.text} commandes`,
      }),
    affiliates: (count) =>
      plural(count, {
        one: `${count.text} affilié`,
        many: `${count.text} d’affiliés`,
        other: `${count.text} affiliés`,
      }),
    domains: (count) =>
      plural(count, {
        one: `${count.text} domaine`,
        many: `${count.text} de domaines`,
        other: `${count.text} domaines`,
      }),
    entries: (count) =>
      plural(count, {
        one: `${count.text} élément`,
        many: `${count.text} d’éléments`,
        other: `${count.text} éléments`,
      }),
    mails: (count) =>
      plural(count, { one: `${count.text} e-mail`, many: `${count.text} d’e-mails`, other: `${count.text} e-mails` }),
    tickets: (count) =>
      plural(count, {
        one: `${count.text} demande`,
        many: `${count.text} de demandes`,
        other: `${count.text} demandes`,
      }),
    tags: (count) =>
      plural(count, {
        one: `${count.text} étiquette`,
        many: `${count.text} d’étiquettes`,
        other: `${count.text} étiquettes`,
      }),
    answers: (count) =>
      plural(count, {
        one: `${count.text} réponse`,
        many: `${count.text} de réponses`,
        other: `${count.text} réponses`,
      }),
    opinions: (count) =>
      plural(count, { one: `${count.text} avis`, many: `${count.text} d’avis`, other: `${count.text} avis` }),
    origins: (count) =>
      plural(count, {
        one: `${count.text} provenance`,
        many: `${count.text} de provenances`,
        other: `${count.text} provenances`,
      }),
    projects: (count) =>
      plural(count, { one: `${count.text} projet`, many: `${count.text} de projets`, other: `${count.text} projets` }),
    rating: (count) => `${count.text} sur 5`,
  },
  all: (count) => `Tout voir (${count})`,
  books: {
    notSetUp: "Comptes non définis",
    setUp: "Définir les comptes",
    journal: "Journal (CSV)",
    datev: "DATEV (CSV)",
    datevNotSetUp: "DATEV : numéros de conseiller et de client manquants",
    datevTwoYears: "DATEV : jours d’un seul exercice",
    left: "DATEV : euros seulement, sans les factures à deux taxes",
    accounts: "Comptes",
    byDays: "Période libre",
    years: "Années",
    months: "Mois",
    states: {
      unplaced: "Compte manquant",
      running: "En cours",
      changed: "Ajouts ultérieurs",
      open: "Non remis",
      handed: "Remis",
    },
    entries: "Écritures",
    count: (count: Count): string =>
      plural(count, {
        one: `${count.text} écriture`,
        many: `${count.text} d’écritures`,
        other: `${count.text} écritures`,
      }),
    empty: "Aucune écriture",
    handOver: (count: Count): string =>
      plural(count, {
        one: `Marquer ${count.text} écriture comme remise`,
        many: `Marquer ${count.text} d’écritures comme remises`,
        other: `Marquer ${count.text} écritures comme remises`,
      }),
    unplaced: {
      at: (rate: string): string => `Aucun compte de produits au taux de ${rate}`,
      from: (country: string, rate: string): string => `Aucun compte de produits pour ${country} au taux de ${rate}`,
    },
    setAccount: "Définir le compte",
    files: "Fichiers",
    all: "Toutes les écritures",
    takeBack: "Annuler la remise",
    takeBackQuestion: (day: string): string => `Annuler la remise du ${day} ?`,
    takeBackConsequence: (count: Count): string =>
      plural(count, {
        one: `${count.text} écriture sera considérée comme non remise`,
        many: `${count.text} d’écritures seront considérées comme non remises`,
        other: `${count.text} écritures seront considérées comme non remises`,
      }),
    omitted: (count: Count): string =>
      plural(count, {
        one: `${count.text} écriture absente du fichier DATEV`,
        many: `${count.text} d’écritures absentes du fichier DATEV`,
        other: `${count.text} écritures absentes du fichier DATEV`,
      }),
    reasons: { currency: "Autre devise", two_taxes: "Deux taxes" },
    revenue: "Compte de produits",
    digits: (count: Count): string => `${count.text} chiffres`,
    onlyFrom: (country: string): string => `Seulement pour les achats depuis : ${country}`,
  },
  exports: {
    empty: "Aucun export",
    kind: "Contenu",
    kinds: {
      customers: "Clients",
      domains: "Domaines",
      invoices: "Factures",
      lines: "Lignes des factures",
      corrections: "Avoirs et notes de débit",
      orders: "Commandes",
      quotes: "Devis",
      billables: "Éléments facturables",
      commissions: "Commissions des affiliés",
      services: "Services",
      transactions: "Paiements et remboursements",
    },
    columns: "Colonnes",
    filters: "Filtres",
    filtersHint: (most: string) => `Jusqu’à ${most}`,
    add: "Ajouter un filtre",
    column: "Colonne",
    test: "Condition",
    tests: {
      contains: "contient",
      is: "est",
      atLeast: "au moins",
      atMost: "au plus",
      from: "le ou après le",
      until: "le ou avant le",
    },
    value: "Valeur",
    amountHint: "Dans la devise de chaque ligne",
    download: "Télécharger (CSV)",
    export: "Exporter",
    conditions: {
      contains: (column: string, value: string) => `${column} contient ${value}`,
      is: (column: string, value: string) => `${column} : ${value}`,
      atLeast: (column: string, value: string) => `${column} au moins ${value}`,
      atMost: (column: string, value: string) => `${column} au plus ${value}`,
      from: (column: string, value: string) => `${column} à partir du ${value}`,
      until: (column: string, value: string) => `${column} jusqu’au ${value}`,
    },
    rows: "Lignes",
    order: "Ordre dans le fichier",
    preview: "Aperçu",
    first: (shown: string, all: string) => `${shown} premières sur ${all}`,
    nothing: "Aucune ligne",
    waits: "Aperçu dès que chaque filtre a une valeur",
  },
  sending: {
    open: "Envoyer régulièrement",
    edit: "Modifier l’envoi régulier",
    title: "Envois réguliers",
    what: "Contenu",
    when: "Calendrier",
    recipients: "Destinataires",
    next: "Prochain envoi",
    last: "Dernier envoi",
    never: "Pas encore",
    paused: "Suspendu",
    rhythm: "Fréquence",
    rhythms: { Daily: "Chaque jour", Weekly: "Chaque semaine", Monthly: "Chaque mois", Quarterly: "Chaque trimestre" },
    daily: (hour: string) => `Chaque jour, ${hour}`,
    weekly: (day: string, hour: string) => `Chaque ${day}, ${hour}`,
    monthly: (day: string, hour: string) => `Le ${day === "1" ? "1er" : day} de chaque mois, ${hour}`,
    quarterly: (hour: string) => `Le premier jour du trimestre, ${hour}`,
    weekday: "Jour de la semaine",
    day: "Jour du mois",
    dayHint: "De 1 à 28",
    hour: "Heure",
    periods: { yesterday: "Hier", seven_days: "7 derniers jours", last_quarter: "Trimestre dernier" },
    addReport: "Ajouter un rapport",
    addExport: "Ajouter un export",
    withFiles: "Rapports aussi en fichiers CSV",
    filesHint: "Les exports sont toujours joints en fichier",
    colleagues: "Équipe",
    addresses: "Autres adresses",
    addressesHint: (most: string) =>
      `Une par ligne, ${most} au plus ; chiffres et fichiers, sans lien vers les pages de l’équipe`,
    send: "Envoyer maintenant",
    sent: "Envoyé",
    pause: "Suspendre",
    resume: "Reprendre",
    unreached: "Sans accès à tout le contenu",
    question: (what: string) => `Supprimer l’envoi régulier de ${what}`,
    consequence: "Plus aucun e-mail de cet envoi",
  },
  present: (value: string) => `Au ${value}`,
  download: "CSV",
  incomplete: (value: string) => `${value} premières lignes ; toutes dans le fichier`,
  chart: {
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `${value} plus grands ; tous dans le tableau`,
  },
  empty: "Aucune donnée sur cette période",
  change: {
    against: (period: string) => `comparé à ${period}`,
    more: (share: string) => `${share} de plus`,
    less: (share: string) => `${share} de moins`,
    same: "Inchangé",
    fromNothing: "Aucun auparavant",
  },
};
