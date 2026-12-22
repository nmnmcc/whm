import { type Count, pluralOf } from "../../../Plural.ts";
import type { CustomerTexts } from "../../en/customer/index.ts";

const plural = pluralOf("fr");

export const domains: CustomerTexts["domains"] = {
  list: {
    domain: "Nom de domaine",
    status: "État",
    expires: "Enregistré jusqu’au",
    renewal: "Renouvellement",
    automatic: "Automatique",
    ends: "Prend fin",
    price: "Prix",
    find: "Trouver un nom de domaine",
    empty: "Vous n’avez pas encore de nom de domaine.",
    all: "Tout cocher",
    renew: "Ajouter au panier",
    renewed: "Les domaines cochés qui peuvent être renouvelés aujourd’hui sont dans votre panier.",
    unrenewable: (names: string) => `Non renouvelables aujourd’hui : ${names}`,
  },
  years: (n: Count) => plural(n, { one: `${n.text} an`, many: `${n.text} ans`, other: `${n.text} ans` }),
  domain: {
    pending:
      "Ce nom de domaine n’est pas encore enregistré. Nous nous en chargerons dès que sa commande sera payée et vérifiée.",
    pendingRegistration: "Le registre traite cet enregistrement. Il peut prendre plusieurs jours.",
    pendingTransfer: "Le transfert vers nous est en cours. Il peut prendre plusieurs jours.",
    grace: "Ce nom de domaine a expiré, mais peut encore être renouvelé. Faites-le vite pour le garder.",
    redemption:
      "Ce nom de domaine a expiré et le registre va bientôt le supprimer. Il est encore possible de le récupérer, moyennant des frais en plus du renouvellement.",
    expired: "Ce nom de domaine a expiré. Écrivez-nous si vous souhaitez le récupérer.",
    toOrder: "Voir la commande",
    toInvoices: "Voir les factures impayées",
    since: "Chez nous depuis le",
    order: "Commande",
  },
  renewal: {
    title: "Renouvellement",
    isOn: (day: string, years: string, amount: string) =>
      `Le nom de domaine est renouvelé automatiquement : ${amount} pour ${years}, à payer le ${day}.`,
    premium:
      "Le registre demande davantage pour ce nom que pour les autres. Il se renouvelle année par année, à un prix qui lui est propre.",
    isOff: "Le nom de domaine n’est pas renouvelé. À son expiration, quelqu’un d’autre pourra l’enregistrer.",
    from: (day) => `Vous pourrez le renouveler vous-même à partir du ${day}.`,
    turnOn: "Renouveler automatiquement",
    turnOff: "Ne pas renouveler",
    question: (name: string) => `Laisser expirer ${name} ?`,
    consequence:
      "À l’expiration, les sites et les e-mails sous ce nom ne fonctionneront plus, et quelqu’un d’autre pourra l’enregistrer.",
  },
  renewals: {
    now: "Renouveler maintenant",
    hint: "Payez vos noms de domaine d’avance, pour autant d’années que vous voulez et aux prix d’aujourd’hui. Leurs options sont renouvelées avec eux.",
    term: "Durée",
    none: "Vous n’avez pas de nom de domaine à renouveler.",
    until: (day) => `Renouvellement jusqu’au ${day}`,
    from: (day) => `Possible à partir du ${day}`,
    withFee: (fee) => `Ce prix comprend des frais de ${fee}, car le nom de domaine a expiré.`,
    more: "Voici les noms de domaine qui expirent en premier. Vous trouverez les autres par leur nom.",
  },
  extras: {
    title: "Options supplémentaires",
    extra: "Option",
    available: "Disponibles pour ce domaine",
    yearly: "Prix par an",
    dueNow: "À payer maintenant",
    endsOn: (day) => `Prend fin le ${day}`,
    question: (name) => `Ajouter « ${name} » ?`,
    consequence: (amount) => `Vous recevrez une facture de ${amount}. L’option est activée dès qu’elle est payée.`,
    free: "L’option est activée immédiatement et vous ne payez rien maintenant.",
    end: "Résilier",
    endQuestion: (name) => `Résilier « ${name} » ?`,
    endConsequence: {
      idProtection: "Votre nom et votre adresse seront alors visibles dans l’annuaire public.",
      records: "Les enregistrements restent tels quels, mais vous ne pourrez plus les modifier.",
      forwards: "Les e-mails envoyés aux adresses de ce domaine ne seront alors plus redirigés.",
    },
  },
  nameservers: {
    title: "Serveurs de noms",
    change: "Modifier les serveurs de noms",
    unknown: "Nous ne les connaissons pas.",
    ours: "Saisir nos serveurs de noms",
    names: "Noms d’hôte, un par ligne",
    hint: "Deux au minimum. Une modification peut mettre un jour à se propager partout.",
  },
  moving: {
    title: "Transfert vers un autre prestataire",
    locked: "Le nom de domaine est verrouillé : personne ne peut l’emporter. Déverrouillez-le avant un transfert.",
    unlocked: "Le nom de domaine n’est pas verrouillé. Toute personne qui a le code de transfert peut l’emporter.",
    lock: "Verrouiller",
    unlock: "Déverrouiller",
    unlockQuestion: (name: string) => `Déverrouiller ${name} ?`,
    unlockConsequence:
      "Toute personne qui a le code de transfert pourra alors l’emporter. Verrouillez-le de nouveau si vous restez.",
    code: "Code de transfert",
    codeHint: "Le nouveau prestataire vous le demandera. Ne le donnez à personne d’autre.",
    showCode: "Afficher le code de transfert",
    mailed: (email: string) => `Le bureau d’enregistrement envoie le code à ${email}.`,
  },
  registrant: {
    title: "Titulaire",
    hint: "Le nom de domaine est enregistré avec ces données. Écrivez-nous pour les modifier.",
  },
  registry: {
    unknown: "Le bureau d’enregistrement ne répond pas pour le moment. Vous voyez ici nos propres données.",
  },
};
