import type { StaffTexts } from "../../en/staff/index.ts";

export const reports: StaffTexts["reports"] = {
  areas: {
    money: "Argent",
    customers: "Clients et ventes",
    operations: "Exploitation",
    logs: "Journaux",
    files: "Fichiers",
  },
  logs: {
    Health: "Ce qui demande votre attention, et ce sur quoi wsctl fonctionne.",
    DailyWork: "Ce que les tâches quotidiennes ont fait chaque jour, et si elles ont tourné à l’heure.",
    Activities: "Qui a fait quoi, et quand.",
    ModuleCalls:
      "Ce qui a été échangé avec les panneaux, les bureaux d’enregistrement et les prestataires de paiement.",
    Mails: "Chaque e-mail envoyé, et s’il est arrivé.",
    IncomingMails: "Chaque e-mail reçu, et ce qu’il est devenu.",
    Failures: "Les tâches qui ont échoué et attendent quelqu’un.",
    Mistakes: "Là où wsctl lui-même a échoué, d’après le code affiché.",
  },
  find: "Rechercher un rapport",
  books: {
    about:
      "Les écritures des jours choisis, pour votre comptable : sous forme de journal que lisent les logiciels de comptabilité, et de lot d’écritures pour DATEV.",
    notSetUp: "Le compte de chaque sorte d’argent n’est pas encore défini.",
    setUp: "Définir les comptes",
    journal: "Journal (CSV)",
    datev: "DATEV (CSV)",
    datevNotSetUp: "Pour un fichier DATEV, saisissez au même endroit les numéros de conseiller et de client.",
    datevTwoYears: "Un fichier DATEV contient les jours d’un seul exercice. Choisissez des jours d’un même exercice.",
    left: "Le fichier DATEV ne contient que ce qui est comptabilisé en euros, et aucune facture à deux taxes. Le journal contient tout.",
  },
  exports: {
    about:
      "Vos clients, domaines, factures, services ou paiements sous forme de tableau pour un tableur, avec les colonnes et les filtres de votre choix.",
    empty: "Composez un tableau de ce dont vous avez besoin, et téléchargez-le à nouveau quand vous le souhaitez.",
    kind: "Ce qu’il liste",
    kinds: {
      customers: "Clients",
      domains: "Domaines",
      invoices: "Factures",
      services: "Services",
      transactions: "Paiements et remboursements",
    },
    columns: "Colonnes",
    columnsHint: "Le fichier les contient dans l’ordre où elles figurent ici.",
    filters: "Filtres",
    filtersHint: (most: string) =>
      `Le fichier ne contient que les lignes qui satisfont tous les filtres. Vous pouvez en définir jusqu’à ${most}.`,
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
    amountHint: "Dans la devise de chaque ligne.",
    download: "Télécharger (CSV)",
  },
  present: (value: string) => `Au ${value}`,
  download: "Télécharger le tableau (CSV)",
  incomplete: (value: string) => `Seules les ${value} premières lignes sont affichées. Le fichier les contient toutes.`,
  chart: {
    role: "graphique",
    legend: "Ce qui est affiché",
    inCurrency: (what: string, currency: string) => `${what} (${currency})`,
    largest: (value: string) => `Les ${value} plus grands. Le tableau les contient tous.`,
  },
  empty: "Il ne s’est rien passé pendant cette période.",
  change: {
    against: (period: string) => `comparé à ${period}`,
    more: (share: string) => `${share} de plus`,
    less: (share: string) => `${share} de moins`,
    same: "Comme avant",
    fromNothing: "Rien avant",
  },
};
