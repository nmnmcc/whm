import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Aller au contenu",
    manual: "Manuel (en anglais)",
    demo: "Démo",
    source: "Code source",
    languages: "Langue",
    license: "Logiciel libre sous AGPL 3.0",
  },
  title: "wsctl : facturation, mise en service et assistance pour hébergeurs",
  description:
    "Un logiciel libre qui facture vos clients, met leurs serveurs en service, renouvelle leurs noms de domaine et reçoit leurs demandes. Essayez-le en entier dans votre navigateur.",
  opening: {
    title: "L’équipe de nuit de votre hébergement",
    about:
      "wsctl établit les factures, débite les cartes, met les serveurs en service, renouvelle les noms de domaine et relance les personnes qui ont oublié. Au matin, les comptes sont justes, au centime près.",
    tryIt: "Essayer dans le navigateur",
    read: "Lire le manuel",
    promise: "Logiciel libre. Pas de clé de licence, pas de prix par client, et rien n’est transmis à personne.",
  },
  night: {
    title: (day) => `La nuit précédant le ${day}`,
    invoices: "Factures établies pour les renouvellements",
    payments: "Cartes débitées, reçus envoyés",
    reminders: "Rappels aimables en cas d’oubli",
    suspended: "Services suspendus, une semaine de retard",
    reactivated: "Finalement payé, aussitôt réactivé",
    domains: "Noms de domaine renouvelés",
    orders: "Nouvelles commandes en service, mots de passe envoyés",
    tickets: "E-mails de clients devenus des demandes",
    byHand: "Fait à la main",
    note: "Un exemple. Vos chiffres seront différents, la dernière ligne sera la même.",
  },
  demo: {
    title: "Pas de rendez-vous commercial. Ouvrez-la.",
    about:
      "La démo n’est ni une vidéo, ni le serveur de quelqu’un d’autre. C’est wsctl tout entier, avec sa base de données PostgreSQL, qui tourne dans votre navigateur. Prenez la place du client, puis celle de l’équipe, et lisez les e-mails. Appuyez ensuite sur « 30 jours plus tard » : un mois d’activité défile en quelques secondes.",
    open: "Ouvrir la démo",
    note: "Sans inscription. Ce que vous y faites reste sur votre ordinateur.",
  },
  parts: {
    title: "Tout, de la commande au renouvellement",
    billing: {
      name: "Facturation",
      about:
        "Factures, devis, crédit, remboursements, frais de retard, périodes au prorata et taxes par pays et par région, dans autant de devises que vous voulez.",
    },
    store: {
      name: "Boutique",
      about:
        "Produits avec options configurables et supplémentaires, promotions, stock. Vos clients changent d’offre et résilient sans vous écrire.",
    },
    servers: {
      name: "Serveurs",
      about:
        "Les comptes chez cPanel & WHM, DirectAdmin, Plesk et Proxmox VE sont créés, suspendus, réactivés et supprimés selon vos règles.",
    },
    domains: {
      name: "Domaines",
      about:
        "Recherche, enregistrement, transfert et renouvellement chez Namecheap, NameSilo et ResellerClub, avec un prix par extension.",
    },
    payments: {
      name: "Paiements",
      about: "Stripe, PayPal et virement. Les cartes enregistrées paient d’elles-mêmes le jour de l’échéance.",
    },
    support: {
      name: "Assistance",
      about: "Demandes sur le web et par e-mail, réponses types, base de connaissances et état de votre réseau.",
    },
    staff: {
      name: "Équipe",
      about: "Rôles, connexion en deux étapes, rapports, et un journal qui sait qui a fait quoi.",
    },
    api: {
      name: "API",
      about:
        "Ce que l’équipe fait sur les pages, votre programme peut le faire aussi. Les pages utilisent la même API.",
    },
  },
  books: {
    title: "Les chiffres faux n’entrent pas",
    about:
      "La plupart des logiciels vérifient l’argent dans leur code en espérant n’avoir oublié aucun chemin. Chez wsctl, les règles sont dans la base de données elle-même, et rien ne la contourne.",
    refused: "PostgreSQL refuse",
    sum: "une facture dont le total n’est pas la somme de ses lignes",
    final: "la modification d’une facture payée",
    refund: "un remboursement supérieur au paiement",
    twice: "le même paiement une deuxième fois",
    balance: "un crédit qui n’est pas la somme de ses mouvements",
    gap: "la suppression d’une facture émise",
    end: "Même si quelqu’un écrit du SQL à la main à trois heures du matin.",
  },
  speed: {
    title: "Si rapide qu’on recharge pour vérifier",
    about: (customers, invoices) =>
      `Pages terminées par seconde, sur un seul cœur, avec ${customers} clients et ${invoices} factures dans la base de données.`,
    first: "Une facture que personne n’a encore ouverte",
    again: "La même facture, ouverte à nouveau",
    day: "Une journée chargée : toutes sortes de pages, pendant que des factures changent",
    pages: ({ text }) => `${text} par seconde`,
    how: "Comment cela a été mesuré, et ce que cela ne dit pas",
  },
  languages: {
    title: "Chez lui en sept langues",
    about:
      "Les noms, les adresses, les dates, les montants et les pluriels suivent la personne qui lit, dans les pages, les e-mails et les PDF. Aucun pays n’est celui par défaut.",
    due: (sum, day) => `${sum} à payer le ${day}`,
  },
  freedom: {
    title: "À vous, pour de bon",
    about:
      "wsctl est un logiciel libre. Lisez-le, modifiez-le, faites-le tourner pour dix clients ou pour un million. Aucun serveur de licences ne peut vous couper, aucun fichier n’est chiffré, et aucune grille tarifaire n’augmente chaque mois de janvier.",
  },
  start: {
    title: "Commencez ce soir",
    about: "Un programme, une base de données PostgreSQL. Ni Redis, ni cron.",
    young:
      "wsctl est jeune : tout est là et testé, mais personne ne l’utilise encore en production. Vous pourriez être les premiers.",
    install: "Comment l’installer",
    source: "Lire le code source",
  },
  missing: { title: "Il n’y a rien ici", about: "La page que vous cherchez n’existe pas, ou n’existe plus." },
};
