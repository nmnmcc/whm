import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const comparison: StaffTexts["comparison"] = {
  open: "Comparer les comptes",
  views: "Comptes et services",
  agree: (count: Count) =>
    plural(count, {
      one: `${count.text} compte correspond à son service.`,
      many: `${count.text} de comptes correspondent à leurs services.`,
      other: `${count.text} comptes correspondent à leurs services.`,
    }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} compte de revendeur est laissé de côté : son client appartient au revendeur.`,
      many: `${count.text} de comptes de revendeurs sont laissés de côté : leurs clients appartiennent aux revendeurs.`,
      other: `${count.text} comptes de revendeurs sont laissés de côté : leurs clients appartiennent aux revendeurs.`,
    }),
  account: "Compte",
  username: "Nom d’utilisateur",
  customer: "Client",
  state: "État",
  stray: {
    tab: "Uniquement sur le serveur",
    intro:
      "Aucun service ici n’a ces comptes. Ceux que vous choisissez deviennent des services du client ayant la même adresse e-mail, ou d’un nouveau client. Un compte sans adresse e-mail prend l’adresse postmaster de son domaine.",
    accounts: "Comptes à reprendre",
    plan: (name: string) => `Formule « ${name} »`,
    noPlan: "Sans formule",
    all: (count: Count) =>
      plural(count, { one: "Le compte", many: `Les ${count.text} de comptes`, other: `Les ${count.text} comptes` }),
    product: "Produit",
    newProduct: "Un nouveau produit",
    newProductHint: "Il porte le nom de la formule et n’apparaît pas dans la boutique.",
    cycle: "Périodicité",
    price: "Prix",
    email: "Adresse e-mail",
    newCustomer: "Nouveau",
    nobody: "Personne : ni adresse ni domaine",
    since: "Depuis",
    billing: "Clients et facturation",
    group: "Groupe des nouveaux produits",
    newGroup: (server: string) => `Un nouveau groupe « ${server} »`,
    due: "Payé jusqu’au",
    anniversary: "Jour de création",
    anniversaryHint: "Selon la périodicité du compte, le prochain de ces jours après aujourd’hui.",
    oneDay: "Un jour pour tous",
    dueOn: "Jour",
    invites: "Envoyer aux nouveaux clients un lien pour choisir un mot de passe",
    invitesHint: "Sinon, vous pourrez l’envoyer plus tard depuis la page du client.",
    submit: "Reprendre",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} compte est désormais un service.`,
        many: `${count.text} de comptes sont désormais des services.`,
        other: `${count.text} comptes sont désormais des services.`,
      }),
    left: "Non repris",
    why: "Motif",
    empty: "Chaque compte du serveur a un service ici.",
  },
  lost: {
    tab: "Uniquement ici",
    intro:
      "Le serveur n’a aucun compte pour ces services. Y mettre fin ne demande rien au serveur, et ils ne sont plus facturés.",
    services: "Services à terminer",
    all: (count: Count) =>
      plural(count, { one: "Le service", many: `Les ${count.text} de services`, other: `Les ${count.text} services` }),
    service: "Service",
    submit: "Terminer les services",
    ended: "Les services sont terminés.",
    empty: "Chaque service ici a son compte sur le serveur.",
  },
  different: {
    tab: "Différents",
    intro:
      "Ces comptes indiquent autre chose que leurs services. Ce que vous choisissez, les services le reprennent du serveur.",
    service: "Service",
    differences: "Ici et sur le serveur",
    kinds: {
      Domain: "Nom de domaine",
      Username: "Nom d’utilisateur",
      Address: "Adresse IP",
      Plan: "Formule",
      Status: "État",
      Since: "Depuis",
    },
    change: (kind: string, here: string, there: string) => `${kind} : ${here} → ${there}`,
    none: "aucun",
    noProduct: "Aucun produit n’a cette formule.",
    submit: "Reprendre du serveur",
    corrected: "Les services indiquent désormais ce qu’indique le serveur.",
    empty: "Chaque compte indique la même chose que son service.",
  },
};
