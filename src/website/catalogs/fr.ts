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
      "Une facture n’est payée que par les paiements et le crédit enregistrés. Même du SQL écrit à la main n’y change rien.",
    booked: "Enregistré",
    unbooked: "Non enregistré",
  },
  connections: {
    heading: ["Compatible avec", "ce que vous utilisez."],
    about: "S’il manque un panneau, un prestataire de paiement ou un bureau d’enregistrement, une extension l’ajoute.",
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
      "La répétition vérifie chaque enregistrement, puis annule tout. Les mots de passe hachés avec bcrypt, argon2id ou PBKDF2 restent valables.",
    old: "Votre système",
    rehearsal: "Répétition",
    untried:
      "L’import WHMCS suit la documentation publique de son API et n’a pas encore rencontré d’installation réelle.",
  },
  licence: {
    heading: ["Autant de clients", "que vous voulez, licence gratuite."],
    about: "Tout le code source est publié sous AGPL. Il continue de tourner, même sans nous.",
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
      "Il est récent, et aucun hébergeur ne l’utilise encore en production. Le système entier s’ouvre dans votre navigateur.",
  },
  missing: "La page que vous cherchez n’existe pas, ou n’existe plus.",
};
