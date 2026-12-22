import type { Messages } from "../../Messages.ts";
import { pluralOf } from "../../Plural.ts";

const plural = pluralOf("fr");

export const report: Messages["report"] = {
  report: {
    forecast: {
      title: "Renouvellements attendus",
      about:
        "Ce que les services, options supplémentaires et domaines actifs qui se renouvellent rapporteront au cours des douze prochains mois, par mois d’échéance, au montant convenu et après remise des groupes de clients. Les services dont le client a demandé la résiliation n’y figurent pas.",
    },
    year_on_year: {
      title: "Comparaison avec l’année précédente",
      about:
        "Revenu net, nouveaux clients et commandes de chaque mois, à côté du même mois un an plus tôt. Les clients et leurs commandes comptent dans la devise du client.",
    },
    countries: {
      title: "Clients par pays",
      about:
        "Les comptes qui ne sont pas fermés, par pays de leur adresse : combien d’entre eux ont un service actif, et combien de services actifs il y a. Les options supplémentaires ne sont pas comptées.",
    },
    origins: {
      title: "D’où viennent les clients",
      about:
        "Les clients inscrits au cours de la période, par mois et selon leur réponse au champ personnalisé qui demande comment ils vous ont trouvé. Ceux qui n’ont pas répondu sont comptés comme tels. Tant qu’aucun champ ne le demande, le rapport est vide.",
    },
    lifetimes: {
      title: "Durée de vie des services",
      about:
        "Combien de services, d’options supplémentaires et de domaines sont encore actifs et combien ont pris fin, par produit ou extension de domaine et par périodicité, et combien de mois ont duré ceux qui ont pris fin, en moyenne et en médiane : de leur enregistrement jusqu’au jour de leur fin. Ce qui n’a jamais fonctionné, comme une commande annulée, n’y figure pas.",
    },
    daily: {
      title: "Activité par jour",
      about:
        "Commandes passées et acceptées, factures émises et payées, demandes ouvertes et traitées, et demandes de résiliation de chaque jour.",
    },
    income: {
      title: "Revenus par mois",
      about: "Paiements reçus, remboursements et frais des prestataires de paiement.",
    },
    gateways: {
      title: "Revenus par moyen de paiement",
      about: "Paiements reçus, remboursements et frais pour chaque moyen de paiement.",
    },
    products: {
      title: "Ventes par produit",
      about:
        "Services commandés pendant la période, et montants payés pour les services du produit, avec leurs options supplémentaires et changements de formule. Les taxes ajoutées au prix ne sont pas comprises.",
    },
    recurring: {
      title: "Revenu mensuel récurrent",
      about:
        "Ce que les services, options supplémentaires et domaines actifs rapportent par mois, quelle que soit leur période de facturation.",
    },
    taxes: {
      title: "Taxes",
      about:
        "Taxes sur les factures payées, selon la date du paiement. Ce qui corrige une facture payée compte à sa propre date.",
    },
    tax_by_country: {
      title: "Taxes par pays",
      about:
        "Taxes sur les factures payées pendant la période, par pays de l’acheteur et par taux, comme le demande le guichet unique (OSS) de l’Union européenne. L’autoliquidation a son propre rapport. Ce qui corrige une facture payée compte à sa propre date.",
    },
    reverse_charge: {
      title: "Autoliquidation",
      about:
        "Ce que des entreprises d’autres pays ont payé pendant la période et dont elles doivent elles-mêmes la taxe, par numéro de TVA, comme le demande l’état récapitulatif. Ce qui corrige une facture payée compte à sa propre date.",
    },
    aging: { title: "Factures impayées", about: "Ce qu’il reste à payer, selon l’ancienneté du retard." },
    customers: {
      title: "Nouveaux clients et commandes",
      about: "Nombre d’inscriptions, combien ont un service actif aujourd’hui, et nombre de commandes passées.",
    },
    top_customers: {
      title: "Meilleurs clients",
      about:
        "Les 100 clients qui ont le plus payé. Les montants en différentes devises sont comparés selon vos taux de change.",
    },
    credit: {
      title: "Crédits des clients",
      about: "Sommes que vous conservez pour vos clients jusqu’à leur utilisation.",
    },
    promotions: { title: "Promotions", about: "Commandes passées avec un code promotionnel." },
    affiliates: { title: "Affiliation", about: "Clients apportés par vos affiliés, et ce que cela leur a rapporté." },
    cancellations: { title: "Résiliations", about: "Services dont la résiliation a été demandée, et pourquoi." },
    domains: { title: "Domaines arrivant à expiration", about: "Domaines qui expirent dans les 60 jours." },
    domain_notices: {
      title: "Avis d’expiration",
      about:
        "Qui a été prévenu, et quand, qu’un domaine expire ou a expiré, comme preuve pour les registres. Les jours avant l’expiration sont négatifs.",
    },
    hosted_domains: {
      title: "Domaines hébergés",
      about:
        "Où menaient les noms des domaines hébergés et quels certificats présentaient leurs sites web lors du dernier examen, en commençant par ceux qui demandent une intervention.",
    },
    servers: {
      title: "Charge des serveurs",
      about:
        "Nombre de services sur chaque serveur, ce qu’ils rapportent et ce que coûte le serveur par mois, dans votre devise.",
    },
    usage: {
      title: "Comptes les plus remplis",
      about:
        "Ce que chaque service actif utilisait lors de la dernière interrogation de son panneau, au cours de la semaine passée. Tailles en mégaoctets, parts des limites.",
    },
    support: {
      title: "Assistance par service",
      about: "Demandes ouvertes pendant la période, rapidité et qualité des réponses.",
    },
    tags: {
      title: "Demandes par étiquette",
      about: "Demandes ouvertes pendant la période, selon leurs étiquettes actuelles.",
    },
    scores: {
      title: "Avis sur l’équipe",
      about: "Qualité de l’aide de chaque membre de l’équipe, d’après les clients dont la demande est fermée.",
    },
    opinions: { title: "Avis sur les demandes", about: "Ce que les clients ont dit une fois leur demande fermée." },
    answers: {
      title: "Réponses par membre de l’équipe",
      about:
        "Ce que chaque membre de l’équipe a répondu aux clients chaque mois, et dans combien de demandes. Les notes internes ne comptent pas.",
    },
    low_scores: {
      title: "Notes basses",
      about:
        "Notes de un ou deux après la fermeture d’une demande, avec la dernière réponse du membre de l’équipe noté.",
    },
    suspended: {
      title: "Services suspendus",
      about: "Services suspendus en ce moment, avec le motif, les plus anciennement suspendus en premier.",
    },
    credit_given: {
      title: "Crédit accordé",
      about: "Ce qui est venu au crédit des comptes chaque jour, et pourquoi. Ce qui en a été utilisé n’y figure pas.",
    },
    projects: {
      title: "Projets",
      about: "Les projets commencés pendant la période, leur avancement et le temps passé dessus.",
    },
    project_time: {
      title: "Temps passé",
      about:
        "Le temps passé sur les projets pendant la période, par personne et par projet, et la part qui en a été facturée.",
    },
    project_money: {
      title: "Revenus des projets",
      about:
        "Ce que les clients ont payé pendant la période pour le temps passé sur les projets, moins ce que les avoirs ont repris.",
    },
  },
  column: {
    renewals: "Renouvellements",
    expected: "Attendu",
    netYearBefore: "Net un an plus tôt",
    newCustomersYearBefore: "Nouveaux clients un an plus tôt",
    ordersYearBefore: "Commandes un an plus tôt",
    customers: "Clients",
    live: "Encore actifs",
    ended: "Terminés",
    averageMonths: "Mois en moyenne",
    medianMonths: "Mois (médiane)",
    services: "Services actifs",
    origin: "Provenance",
    newOrders: "Commandes passées",
    acceptedOrders: "Commandes acceptées",
    invoicesIssued: "Factures émises",
    invoicesPaid: "Factures payées",
    ticketsOpened: "Demandes ouvertes",
    ticketsAnswered: "Demandes traitées",
    cancellations: "Demandes de résiliation",
    administrator: "Membre de l’équipe",
    opinions: "Avis",
    givenOn: "Donné le",
    comment: "Commentaire",
    since: "Depuis le",
    answers: "Réponses",
    score: "Note",
    answer: "Dernière réponse",
    ticket: "Demande",
    tag: "Étiquette",
    month: "Mois",
    currency: "Devise",
    payments: "Paiements",
    received: "Encaissé",
    refunded: "Remboursé",
    fees: "Frais",
    net: "Net",
    gateway: "Moyen de paiement",
    product: "Produit",
    sold: "Vendus",
    stillActive: "Encore actifs",
    firstAmounts: "Premiers montants",
    invoiced: "Facturé et payé",
    source: "Type",
    active: "Actifs",
    monthly: "Par mois",
    tax: "Taxe",
    country: "Pays",
    vatNumber: "Numéro de TVA",
    rate: "Taux",
    invoices: "Factures",
    base: "Base taxable",
    charged: "Montant de la taxe",
    age: "Retard",
    outstanding: "Reste à payer",
    newCustomers: "Nouveaux clients",
    withService: "Avec un service actif",
    orders: "Commandes",
    customer: "Client",
    email: "E-mail",
    credit: "Crédit",
    code: "Code",
    ordered: "Valeur des commandes",
    visitors: "Visiteurs",
    referrals: "Parrainages",
    earned: "Gagné",
    paidOut: "Versé",
    requestedOn: "Demandée le",
    domain: "Domaine",
    ending: "Prise d’effet",
    reason: "Motif",
    registrar: "Bureau d’enregistrement",
    expiresOn: "Expire le",
    daysFromExpiry: "Jours depuis l’expiration",
    recipient: "Destinataire",
    sentOn: "Envoyé le",
    autoRenew: "Renouvellement automatique",
    server: "Serveur",
    module: "Module",
    suspended: "Suspendus",
    pending: "En attente",
    limit: "Limite",
    income: "Revenus par mois",
    cost: "Coût par mois",
    margin: "Marge par mois",
    disk: "Disque (Mo)",
    diskShare: "De la limite de disque",
    traffic: "Trafic (Mo)",
    trafficShare: "De la limite de trafic",
    department: "Service",
    tickets: "Demandes",
    stillOpen: "Encore ouverts",
    project: "Projet",
    responsible: "Responsable",
    createdOn: "Commencé le",
    isDone: "Terminé",
    tasks: "Tâches",
    tasksDone: "Tâches terminées",
    hours: "Heures",
    billedHours: "Heures facturées",
    firstReplyHours: "Délai médian de première réponse (heures)",
    rating: "Note moyenne",
    company: "Société",
    phone: "Téléphone",
    language: "Langue",
    group: "Groupe de clients",
    status: "Statut",
    marketing: "Souhaite recevoir actualités et offres",
    registeredOn: "Enregistré le",
    lastSignIn: "Dernière connexion",
    nextDue: "Prochaine échéance",
    quantity: "Quantité",
    endsOn: "Prend fin le",
    recurring: "Montant récurrent",
    number: "Numéro",
    issuedOn: "Émise le",
    dueOn: "Échéance",
    paidOn: "Payée le",
    subtotal: "Sous-total",
    taxes: "Taxes",
    total: "Total",
    paid: "Payé",
    cycle: "Périodicité",
    day: "Date",
    invoice: "Facture",
    reference: "Référence",
    amount: "Montant",
    fee: "Frais",
    description: "Libellé",
    document: "Pièce",
    debitAccount: "Compte débité",
    creditAccount: "Compte crédité",
    leading: "Mène vers",
    addresses: "Adresses",
    certificate: "Certificat",
    issuer: "Émis par",
    validUntil: "Valide jusqu’au",
    checkedOn: "Examiné le",
  },
  age: {
    not_due: "Non échu",
    up_to_30: "1 à 30 jours",
    up_to_60: "31 à 60 jours",
    up_to_90: "61 à 90 jours",
    over_90: "Plus de 90 jours",
  },
  source: { product: "Produit", addon: "Option supplémentaire", domain: "Domaine" },
  answer: { yes: "Oui", no: "Non" },
  unanswered: "Sans réponse",
  everyYears: (years) =>
    plural(years, { one: "Annuel", many: `Tous les ${years.text} ans`, other: `Tous les ${years.text} ans` }),
  perCurrency: "Les montants sont indiqués par devise et ne sont pas additionnés d’une devise à l’autre.",
  converted: "Total converti selon vos taux de change",
};
