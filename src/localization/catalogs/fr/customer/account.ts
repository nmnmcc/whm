import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    name: "Nom",
    nameHint: "Votre nom complet, tel que vous l’écrivez.",
    company: "Entreprise",
    phone: "Téléphone",
    phoneHint: "Avec + et l’indicatif du pays.",
    taxId: "Numéro fiscal ou de TVA",
    taxIdHint:
      "Le numéro sous lequel votre entreprise paie les taxes sur les ventes, si elle en a un. Un numéro de TVA commence par son pays, comme FR ou GB.",
    taxIdState: {
      awaited:
        "Nous interrogeons l’administration fiscale sur ce numéro. Tant qu’il n’est pas confirmé, nous appliquons les taxes comme pour tous ceux qui n’en ont pas.",
      confirmed: "L’administration fiscale a confirmé ce numéro.",
      unknown:
        "L’administration fiscale ne connaît pas ce numéro. Veuillez le vérifier. Tant qu’il n’est pas confirmé, nous appliquons les taxes comme pour tous ceux qui n’en ont pas.",
    },
    language: "Langue",
    languageHint: "Celle de ces pages et des e-mails que nous vous envoyons.",
    timeZone: "Fuseau horaire",
    timeZoneNone: "Celui de votre navigateur",
    marketing: "Recevoir les actualités et les offres",
    credit: "Crédit",
    since: "Client depuis le",
  },
  email: {
    title: "Adresse e-mail",
    next: "Nouvelle adresse e-mail",
    hint: "Vous vous connecterez désormais avec cette adresse. Nous y enverrons un lien pour confirmer qu’elle est à vous.",
    password: "Votre mot de passe",
    save: "Changer l’adresse",
    done: "Votre adresse est changée. Veuillez la confirmer à l’aide du lien que nous y avons envoyé.",
  },
  contacts: {
    intro:
      "Les contacts peuvent se connecter avec leur propre mot de passe et faire ce que vous leur permettez. Ils peuvent aussi recevoir une copie de nos e-mails.",
    add: "Ajouter un contact",
    edit: "Modifier le contact",
    canSignIn: "Peut se connecter",
    canSignInHint: "Nous envoyons au contact un lien pour choisir un mot de passe.",
    permissions: "Peut utiliser",
    copies: "Reçoit une copie des e-mails concernant",
    lastLogin: "Dernière connexion",
    never: "Jamais",
    question: (name: string) => `Supprimer ${name} ?`,
    consequence: "Le contact ne pourra plus se connecter et ne recevra plus d’e-mails.",
  },
  mails: {
    intro: "Les e-mails que nous vous avons envoyés, à vous et à vos contacts.",
    subject: "Objet",
    to: "À",
    date: "Date",
  },
};
