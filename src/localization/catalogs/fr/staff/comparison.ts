import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const comparison: StaffTexts["comparison"] = {
  open: "Vérification des comptes",
  again: "Vérifier à nouveau",
  checked: "Comptes vérifiés",
  at: "Dernière vérification",
  accounts: "Comptes",
  agreeing: "Identiques",
  different: "Différents",
  onlyThere: "Uniquement sur le serveur",
  onlyHere: "Uniquement dans wsctl",
  resold: (count: Count) =>
    plural(count, {
      one: `${count.text} compte de revendeur, non listé`,
      many: `${count.text} de comptes de revendeurs, non listés`,
      other: `${count.text} comptes de revendeurs, non listés`,
    }),
  views: "Comptes et services",
  differences: "Différences",
  all: "Tous",
  empty: "Aucune différence",
  noneAgrees: "Aucun compte identique",
  account: "Compte",
  username: "Nom d’utilisateur",
  customer: "Client",
  state: "État",
  field: "Champ",
  treatment: "Traitement",
  none: "aucun",
  noProduct: "Aucun produit avec cette formule",
  kinds: {
    Domain: "Nom de domaine",
    Username: "Nom d’utilisateur",
    Address: "Adresse IP",
    Plan: "Formule",
    Status: "État",
    Since: "Depuis",
  },
  settle: { Here: "Mettre à jour wsctl", There: "Mettre à jour le serveur", End: "Terminer le service" },
  apply: (count: Count) =>
    plural(count, {
      one: `Appliquer ${count.text} modification`,
      many: `Appliquer ${count.text} de modifications`,
      other: `Appliquer ${count.text} modifications`,
    }),
  applied: (count: Count) =>
    plural(count, {
      one: `${count.text} modification appliquée`,
      many: `${count.text} de modifications appliquées`,
      other: `${count.text} modifications appliquées`,
    }),
  ordered: (count: Count) =>
    plural(count, {
      one: `${count.text} modification demandée au serveur`,
      many: `${count.text} de modifications demandées au serveur`,
      other: `${count.text} modifications demandées au serveur`,
    }),
  effects: {
    plan: (plan: string, name: string) => `Formule « ${plan} », ${name}`,
    suspend: (name: string) => `Suspendre ${name}`,
    resume: (name: string) => `Rétablir ${name}`,
    end: (service: string) => `Fin de ${service}`,
    monthly: (amount: string) => `${amount} / mois`,
  },
  take: {
    title: (name: string) => `Reprendre ${name}`,
    submit: "Reprendre",
    newCustomer: "Nouveau client",
    another: "Autre client",
    same: (plan: string) => `Autres comptes avec la formule « ${plan} »`,
    sameNone: "Autres comptes sans formule",
    all: (count: Count) =>
      plural(count, { one: "Le compte", many: `Les ${count.text} de comptes`, other: `Les ${count.text} comptes` }),
    product: "Produit",
    newProduct: "Nouveau produit",
    cycle: "Périodicité",
    price: "Prix",
    email: "Adresse e-mail",
    nobody: "Ni adresse ni domaine",
    since: "Depuis",
    group: "Groupe des nouveaux produits",
    newGroup: (server: string) => `Nouveau groupe « ${server} »`,
    due: "Payé jusqu’au",
    anniversary: "Prochain jour de création dans le cycle",
    oneDay: "Même jour pour tous",
    dueOn: "Jour",
    invites: "Envoyer aux nouveaux clients un lien de mot de passe",
    taken: (count: Count) =>
      plural(count, {
        one: `${count.text} compte repris`,
        many: `${count.text} de comptes repris`,
        other: `${count.text} comptes repris`,
      }),
    left: "Non repris",
    why: "Motif",
  },
};
