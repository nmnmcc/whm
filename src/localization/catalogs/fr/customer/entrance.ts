import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    closed: "Création de comptes fermée",
    withOrder: "Nouveau compte uniquement avec une commande",
    known: "Se connecter avec un compte existant",
    currency: "Devise",
    currencyHint: "Définitive",
    create: "Créer un compte",
    elsewhere: (provider: string) => `Connexion avec ${provider}`,
    emailHint: "Une autre adresse doit être confirmée",
  },
  elsewhere: {
    or: "Ou avec",
    with: (name: string) => `Avec ${name}`,
    working: "Connexion en cours …",
    cancelled: "Connexion annulée",
    again: "Se connecter",
    unknown: "Associé à aucun compte",
    register: "Créer un compte",
    connectLater: "Les comptes existants s’associent sous « Connexion et sécurité »",
  },
  verify: {
    confirm: "Confirmer",
    done: "Adresse confirmée",
  },
  invitation: {
    intro: (account: string, company: string) => `Compte de ${account} chez ${company}`,
    asYou: (name: string, email: string) => `Connexion : ${name}, ${email}`,
    accept: "Accepter",
    emailHint: "Une autre adresse doit être confirmée",
    join: "Accepter",
    known: "Se connecter et accepter",
  },
  servicePassword: {
    once: (time: string) => `Visible une seule fois, jusqu’au ${time}`,
    show: "Afficher le mot de passe",
  },
  unsubscribe: {
    intro: "Les factures et messages sur les services ne sont pas concernés",
    confirm: "Se désabonner",
    done: "Désabonné",
  },
};
