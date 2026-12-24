import { fullName } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} est un logiciel libre de facturation et d’automatisation pour les hébergeurs web, une alternative à WHMCS sur votre propre serveur.`,
  kind: "Logiciel pour hébergeurs",
  docs: "Documentation",
  source: "Code source",
  demo: "Ouvrir la démo",
  menu: "Site",
  status: (version) => `Version ${version} en développement`,
  opening: {
    heading: ["Votre hébergement.", "Vos règles."],
    about: [
      "L’alternative libre à WHMCS. ",
      "Factures, paiements, mise en service et assistance, sur votre propre serveur.",
    ],
  },
  workbench: {
    income: "Revenu récurrent",
    customers: "Clients",
    services: "Services",
    type: "Type",
    subject: "Objet",
    customer: "Client",
    status: "État",
    ticket: "Demande",
    order: "Commande",
    service: "Service",
    invoice: "Facture",
    cancellation: "Résiliation",
    unanswered: "Sans réponse",
    paid: "Payée",
    failed: "Échec",
    overdue: "En retard",
    requested: "Demandée",
  },
  money: {
    heading: ["Une facture est payée", "quand l’argent est là."],
    about:
      "Le serveur recalcule chaque prix. Une facture n’est payée que par les paiements et le crédit enregistrés. Cette règle est dans la base de données, et même du SQL écrit à la main ne la contourne pas.",
    attempts: {
      free: "Commande de 120,00 € envoyée avec un total de 0,00 €",
      marked: "Facture passée à payée sans paiement enregistré",
      twice: "Le même paiement enregistré deux fois",
      refund: "Remboursement de 50,00 € sur un paiement de 45,00 €",
    },
    refused: "Refusé",
  },
  connections: {
    heading: ["Compatible avec", "ce que vous utilisez."],
    about:
      "S’il manque un panneau, un prestataire de paiement ou un bureau d’enregistrement, une extension l’ajoute. Tous ceux ci-dessus sont aussi des extensions.",
    kinds: {
      panels: "Panneaux d’hébergement",
      machines: "Serveurs virtuels et de jeu",
      payments: "Paiements",
      domains: "Domaines",
      taxes: "Taxes et factures électroniques",
    },
    untried: "Ces connexions sont testées avec des systèmes simulés, et pas encore avec des comptes réels.",
  },
  move: {
    heading: ["Répétez la migration.", "L’ancien système ne bouge pas."],
    about:
      "Clients, services, domaines, factures et demandes sont lus par l’API de WHMCS ou depuis des fichiers CSV. La répétition rend compte de chaque enregistrement, puis annule tout. Les mots de passe hachés avec bcrypt, argon2id ou PBKDF2 restent valables.",
    columns: { records: "Données", read: "Lus", ready: "Prêts", wrong: "À corriger" },
    records: {
      customers: "Clients",
      services: "Services",
      domains: "Domaines",
      invoices: "Factures",
      tickets: "Demandes",
    },
    done: "Répétition terminée. Rien n’a été conservé.",
    sample: "Données d’exemple",
    untried:
      "L’import WHMCS suit la documentation publique de son API et n’a pas encore rencontré d’installation réelle.",
  },
  licence: {
    heading: ["Autant de clients", "que vous voulez, licence gratuite."],
    about:
      "Tout le code source est publié sous AGPL. Vous pouvez le lire, le modifier et continuer à l’utiliser, même sans nous.",
    counts: { customers: "Clients", services: "Services", invoices: "Factures", fee: "Votre licence" },
  },
  speed: {
    heading: "Plus de dix fois plus rapide.",
    about:
      "Les pages variées d’une journée, avec un seul cœur par programme, sur la même machine et avec les mêmes données.",
    unit: "pages/s",
    method: "Méthode",
  },
  end: {
    heading: ["Ne nous croyez pas.", "Vérifiez."],
    about:
      "Il est récent, et aucun hébergeur ne l’utilise encore en production. Le système entier s’ouvre dans votre navigateur, et le code source est lisible.",
  },
  missing: "La page que vous cherchez n’existe pas, ou n’existe plus.",
};
