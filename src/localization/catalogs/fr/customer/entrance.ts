import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "Un compte vous permet de commander et de gérer vos services.",
    closed: "Il n’est pas possible de créer un compte ici pour le moment.",
    withOrder:
      "Votre compte se crée avec votre première commande. Choisissez un produit dans la boutique : vous reviendrez ici au moment de commander.",
    known: "Vous avez déjà un compte ? Se connecter",
    currency: "Devise",
    currencyHint: "Vos prix et vos factures sont dans cette devise. Elle ne peut plus être changée ensuite.",
    create: "Créer le compte",
    elsewhere: (provider: string) =>
      `Vous vous connectez avec ${provider}. Vérifiez ce qu’il nous a transmis et complétez le reste.`,
    emailHint:
      "Si vous choisissez une autre adresse que celle connue du service, nous vous demanderons de la confirmer.",
  },
  elsewhere: {
    or: "Ou avec un compte que vous avez ailleurs :",
    with: (name: string) => `Avec ${name}`,
    working: "Un instant, s’il vous plaît…",
    cancelled: "Vous ne vous êtes pas connecté auprès du service.",
    again: "Retour à la connexion",
    unknown: "Aucun compte ici n’est encore associé à ce compte du service.",
    register: "Créer un nouveau compte avec",
    connectLater:
      "Vous avez déjà un compte ici ? Connectez-vous avec votre mot de passe, puis associez le service dans « Connexion et sécurité ».",
  },
  verify: {
    intro: "Vous confirmez ainsi que cette adresse est la vôtre.",
    confirm: "Confirmer mon adresse",
    done: "Merci. Votre adresse est confirmée.",
  },
  invitation: {
    intro: (account: string, company: string) =>
      `Vous êtes invité à rejoindre le compte de ${account} chez ${company}.`,
    asYou: (name: string, email: string) => `Vous êtes connecté en tant que ${name} (${email}).`,
    accept: "Accepter l’invitation",
    isNew: "Choisissez un mot de passe : vous pourrez ensuite vous connecter ici.",
    emailHint: "Si vous indiquez une autre adresse que celle à laquelle nous avons écrit, vous devrez la confirmer.",
    join: "Enregistrer et continuer",
    known: "Vous vous êtes déjà connecté ici ? Se connecter pour accepter",
  },
  unsubscribe: {
    intro:
      "Vous ne recevrez plus nos actualités ni nos offres. Les factures et les messages au sujet de vos services vous parviendront toujours.",
    confirm: "Ne plus recevoir d’actualités ni d’offres",
    done: "C’est fait. Vous ne recevrez plus nos actualités ni nos offres.",
  },
};
