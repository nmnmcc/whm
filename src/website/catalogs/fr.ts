import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "Aller au contenu",
    menu: "Menu",
    manual: "Manuel (en anglais)",
    demo: "Démo",
    source: "Code source",
    languages: "Langue",
    license: "Logiciel libre sous AGPL 3.0",
  },
  title: "Web System Control (whm) : facturation, mise en service et assistance pour hébergeurs",
  description:
    "Web System Control (whm) est un logiciel libre qui facture vos clients, met leurs serveurs en service, renouvelle leurs noms de domaine et reçoit leurs demandes. Essayez-le en entier dans votre navigateur.",
  opening: {
    kind: "Facturation, mise en service et assistance pour hébergeurs",
    title: "L’équipe de nuit de votre hébergement",
    about:
      "whm établit les factures, débite les cartes, met les serveurs en service, renouvelle les noms de domaine et relance les personnes qui ont oublié. Au matin, les comptes sont justes, au centime près.",
    tryIt: "Essayer dans le navigateur",
    read: "Lire le manuel",
    promise: "Logiciel libre. Pas de clé de licence, pas de prix par client, et rien n’est transmis à personne.",
  },
  night: {
    title: "Pendant que vous dormez",
    about:
      "Chaque nuit, whm passe en revue tous les comptes, noms de domaine et factures, et fait ce qu’il y a à faire.",
    invoices: "Factures établies pour les renouvellements",
    payments: "Cartes débitées, reçus envoyés",
    reminders: "Rappels aimables en cas d’oubli",
    suspended: "Services suspendus, une semaine de retard",
    reactivated: "Finalement payé, aussitôt réactivé",
    domains: "Noms de domaine renouvelés",
    orders: "Nouvelles commandes en service, mots de passe envoyés",
    tickets: "E-mails de clients devenus des demandes",
    byHand: "Fait à la main",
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
    taxes: {
      name: "Taxes",
      about:
        "Les taux de l’Union européenne se tiennent à jour tout seuls. Les numéros de TVA sont vérifiés auprès de l’administration fiscale. Et quand c’est au client de payer la taxe, la facture le dit, avec les mots de la loi et dans sa langue.",
    },
    servers: {
      name: "Serveurs",
      about: "Les comptes de vos panneaux sont créés, suspendus, réactivés et supprimés selon vos règles.",
    },
    domains: {
      name: "Domaines",
      about: "Recherche, enregistrement, transfert et renouvellement, avec votre propre prix pour chaque extension.",
    },
    payments: {
      name: "Paiements",
      about: "Les cartes enregistrées paient d’elles-mêmes le jour de l’échéance.",
      transfer: "Virement bancaire",
    },
    support: {
      name: "Assistance",
      about: "Demandes sur le web et par e-mail, réponses types, base de connaissances et état de votre réseau.",
    },
    staff: {
      name: "Équipe",
      about: "Rôles, connexion en deux étapes, rapports, et un journal qui sait qui a fait quoi.",
    },
  },
  books: {
    title: "Les chiffres faux n’entrent pas",
    about:
      "La plupart des logiciels vérifient l’argent dans leur code en espérant n’avoir oublié aucun chemin. Chez whm, les règles sont dans la base de données elle-même, et rien ne la contourne.",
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
    how: "Comment cela a été mesuré, et ce que cela ne dit pas",
  },
  api: {
    title: "Ce que vous cliquez, un programme peut l’appeler",
    about: "Ce que l’équipe fait sur les pages, votre programme peut le faire aussi. Les pages utilisent la même API.",
    calls: ({ text }) => `${text} appels, un seul contrat`,
    write: "Établir une facture",
    issue: "L’émettre",
    print: "La garder en PDF",
    read: "Consulter les appels",
  },
  languages: {
    title: "Chez lui en sept langues",
    about:
      "Les noms, les adresses, les dates, les montants et les pluriels suivent la personne qui lit, dans les pages, les e-mails et les PDF. Aucun pays n’est celui par défaut.",
  },
  demo: {
    title: "Pas de rendez-vous commercial. Ouvrez-la.",
    about:
      "La démo n’est ni une vidéo, ni le serveur de quelqu’un d’autre. C’est whm tout entier, avec sa base de données PostgreSQL, qui tourne dans votre navigateur.",
    shop: "Commandez quelque chose et payez, avec une carte qui n’existe pas.",
    office: "Répondez à une demande, consultez les comptes, changez n’importe quel paramètre.",
    mails: "Lisez ce que whm écrit, exactement comme cela arrive.",
    time: "Laissez passer un mois, et voyez qui a payé.",
    open: "Ouvrir la démo",
    note: "Sans inscription. Ce que vous y faites reste sur votre ordinateur.",
  },
  freedom: {
    title: "À vous, pour de bon",
    about:
      "whm est un logiciel libre. Lisez-le, modifiez-le, faites-le tourner pour dix clients ou pour un million. Aucun serveur de licences ne peut vous couper, aucun fichier n’est chiffré, et aucune grille tarifaire n’augmente chaque mois de janvier.",
  },
  start: {
    title: "Commencez ce soir",
    about: "Un programme, une base de données PostgreSQL. Ni Redis, ni cron.",
    young:
      "whm est jeune : tout est là et testé, mais personne ne l’utilise encore en production. Vous pourriez être les premiers.",
    install: "Comment l’installer",
    source: "Lire le code source",
  },
  pictures: {
    invoices: "La liste des factures, vue par l’équipe",
    report: "Les recettes par mois, vues par l’équipe sur un téléphone",
    ticket: "Un échange avec un client, vu par l’équipe",
    store: "La boutique",
    home: "La page d’accueil d’un client sur un téléphone",
    invoice: "Une facture sur un téléphone",
  },
  missing: { title: "Il n’y a rien ici", about: "La page que vous cherchez n’existe pas, ou n’existe plus." },
};
