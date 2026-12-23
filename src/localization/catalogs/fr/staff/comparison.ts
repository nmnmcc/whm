import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const comparison: StaffTexts["comparison"] = {
  open: "Comparer les comptes",
  views: "Comptes et services",
  agree: (count: Count) =>
    plural(count, {
      one: `${count.text} compte identique`,
      many: `${count.text} de comptes identiques`,
      other: `${count.text} comptes identiques`,
    }),
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} compte de revendeur, non listé`,
      many: `${count.text} de comptes de revendeurs, non listés`,
      other: `${count.text} comptes de revendeurs, non listés`,
    }),
  account: "Compte",
  username: "Nom d’utilisateur",
  customer: "Client",
  state: "État",
  stray: {
    tab: "Uniquement sur le serveur",
    accounts: "Comptes à reprendre",
    plan: (name: string) => `Formule « ${name} »`,
    noPlan: "Sans formule",
    all: (count: Count) =>
      plural(count, { one: "Le compte", many: `Les ${count.text} de comptes`, other: `Les ${count.text} comptes` }),
    product: "Produit",
    newProduct: "Nouveau produit",
    cycle: "Périodicité",
    price: "Prix",
    email: "Adresse e-mail",
    newCustomer: "Nouveau",
    nobody: "Ni adresse ni domaine",
    since: "Depuis",
    billing: "Clients et facturation",
    group: "Groupe des nouveaux produits",
    newGroup: (server: string) => `Nouveau groupe « ${server} »`,
    due: "Payé jusqu’au",
    anniversary: "Prochain jour de création dans le cycle",
    oneDay: "Même jour pour tous",
    dueOn: "Jour",
    invites: "Envoyer aux nouveaux clients un lien de mot de passe",
    submit: "Reprendre",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} compte repris`,
        many: `${count.text} de comptes repris`,
        other: `${count.text} comptes repris`,
      }),
    left: "Non repris",
    why: "Motif",
    empty: "Aucun compte sans service",
  },
  lost: {
    tab: "Uniquement ici",
    intro: "Fin de la facturation ; serveur inchangé",
    services: "Services à terminer",
    all: (count: Count) =>
      plural(count, { one: "Le service", many: `Les ${count.text} de services`, other: `Les ${count.text} services` }),
    service: "Service",
    submit: "Terminer les services",
    ended: "Services terminés",
    empty: "Aucun service sans compte",
  },
  different: {
    tab: "Différents",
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
    noProduct: "Aucun produit avec cette formule",
    submit: "Reprendre du serveur",
    corrected: "Services mis à jour",
    empty: "Aucune différence",
  },
};
