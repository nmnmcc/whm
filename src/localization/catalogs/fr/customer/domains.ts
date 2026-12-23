import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("fr");

export const domains: CustomerTexts["domains"] = {
  list: {
    status: "État",
    expires: "Enregistré jusqu’au",
    find: "Rechercher un nom de domaine",
  },
  years: (n: Count) => plural(n, { one: `${n.text} an`, many: `${n.text} ans`, other: `${n.text} ans` }),
  domain: {
    pending: "En attente de paiement et de vérification",
    pendingRegistration: "Enregistrement en cours, jusqu’à plusieurs jours",
    pendingTransfer: "Transfert en cours, jusqu’à plusieurs jours",
    grace: "Expiré, encore renouvelable",
    redemption: "Expiré, suppression proche ; renouvelable avec des frais",
    expired: "Expiré",
    toOrder: "Commande",
    toInvoices: "Factures impayées",
    since: "Début",
    order: "Commande",
  },
  renewal: {
    title: "Renouvellement",
    isOn: (day: string, years: string, amount: string) => `${day} : ${amount} pour ${years}`,
    premium: "Nom premium, annuel à son propre prix",
    isOff: "Désactivé",
    from: (day) => `Renouvelable à partir du ${day}`,
    turnOn: "Renouveler automatiquement",
    turnOff: "Arrêter le renouvellement automatique",
    question: (name: string) => `Laisser expirer ${name}`,
    consequence: "Sites et e-mails s’arrêtent à l’échéance ; le nom redevient libre",
  },
  renewals: {
    term: "Durée",
    until: (day) => `Jusqu’au ${day}`,
    withFee: (fee) => `Dont ${fee} de frais après expiration`,
  },
  extras: {
    title: "Options supplémentaires",
    extra: "Option",
    available: "Disponibles",
    yearly: "Prix par an",
    dueNow: "À payer maintenant",
    endsOn: (day) => `Prend fin le ${day}`,
    question: (name) => `Ajouter ${name}`,
    consequence: (amount) => `Facture de ${amount} ; activé après paiement`,
    free: "Activé aussitôt, rien à payer",
    end: "Résilier",
    endQuestion: (name) => `Résilier ${name}`,
    endConsequence: {
      idProtection: "Nom et adresse deviennent publics",
      records: "Les enregistrements restent, sans modification possible",
      forwards: "La redirection s’arrête",
    },
  },
  nameservers: {
    title: "Serveurs de noms",
    change: "Modifier les serveurs de noms",
    unknown: "Inconnus",
    ours: "Utiliser ceux par défaut",
    names: "Noms d’hôte",
    hint: "Un par ligne, deux au moins",
  },
  moving: {
    title: "Transfert vers un autre prestataire",
    locked: "Verrouillé",
    unlocked: "Non verrouillé",
    lock: "Verrouiller",
    unlock: "Déverrouiller",
    unlockQuestion: (name: string) => `Déverrouiller ${name}`,
    unlockConsequence: "Transférable avec le code de transfert",
    code: "Code de transfert",
    showCode: "Afficher",
    mailed: (email: string) => `Envoyé par le bureau d’enregistrement à ${email}`,
  },
  registrant: {
    title: "Titulaire",
  },
  registry: {
    unknown: "Le bureau d’enregistrement ne répond pas ; données locales affichées",
  },
};
