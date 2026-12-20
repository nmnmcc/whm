import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    name: "Nom",
    nameHint: "Votre nom complet, tel que vous l’écrivez.",
    company: "Entreprise",
    phone: "Téléphone",
    phoneHint: "Avec + et l’indicatif du pays.",
    hasAddress: "Indiquer une adresse",
    locked: "Contactez-nous si l’une de ces informations a changé :",
    taxId: "Numéro fiscal ou de TVA",
    taxIdHint: "Le numéro sous lequel votre entreprise paie les taxes sur les ventes, si elle en a un.",
    language: "Langue",
    languageHint: "Celle des e-mails, des factures et des devis de ce compte.",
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
  address: {
    title: "Adresse pour nos e-mails",
    hint: "Tout ce qui concerne ce compte y est envoyé. Vous vous connectez toujours avec votre propre adresse, qui ne change pas.",
    save: "Changer l’adresse",
    done: "L’adresse est changée. Nous en avons informé l’ancienne.",
  },
  phonePin: {
    title: "Code téléphonique",
    intro:
      "Notre équipe vous le demande quand vous nous appelez, pour s’assurer qu’il s’agit bien de vous. Nous ne le demandons jamais quand nous vous appelons, ni par e-mail.",
    make: "Créer un code",
    renew: "Créer un nouveau code",
  },
  mailKinds: {
    title: "Ce que nous y envoyons",
    intro:
      "Les contacts reçoivent ce que vous choisissez pour chacun d’eux. Les e-mails sur les domaines arrivent toujours ici si aucun contact ne les reçoit. Ceux sur les mots de passe et la connexion vont toujours à la personne concernée.",
    kinds: "E-mails sur",
  },
  entryLinks: {
    title: "Liens qui vous connectent",
    intro: (company: string) =>
      `D’autres sites de ${company}, un portail par exemple, peuvent ouvrir ce compte sans vous redemander de mot de passe.`,
    allow: "Autoriser ces liens",
  },
  owner: {
    title: "Céder le compte",
    intro:
      "La personne à qui vous cédez le compte décide ensuite de tout. Vous y restez comme contact, avec tous les droits.",
    nobody:
      "Ajoutez d’abord aux contacts la personne qui doit reprendre le compte. Vous pourrez le lui céder dès qu’elle aura accepté l’invitation.",
    next: "Nouveau titulaire",
    save: "Céder le compte",
  },
  person: {
    title: "Vous",
    name: "Votre nom",
    nameHint: "C’est ainsi que vous voient les autres personnes de vos comptes et notre équipe.",
    languageHint: "Celle de ces pages et des e-mails au sujet de votre connexion.",
    removeTitle: "Supprimer votre accès",
    removeHint:
      "Nous oublions alors votre nom, votre adresse et votre mot de passe. Ce n’est possible que si aucun compte ne vous appartient et que vous n’êtes dans aucun autre.",
    remove: "Supprimer mon accès",
  },
  accounts: {
    intro: "Vous accédez à tous ces comptes avec la même adresse et le même mot de passe.",
    none: "Vous n’êtes encore dans aucun compte. Ouvrez le vôtre, ou demandez au titulaire d’un compte de vous inviter.",
    name: "Compte",
    role: "Votre rôle",
    owner: "Titulaire",
    contact: "Contact",
    choose: "Continuer ici",
    isCurrent: "Vous êtes ici",
    add: "Ouvrir un autre compte",
    leave: "Quitter",
    question: (name: string) => `Quitter le compte ${name} ?`,
    consequence: "Vous ne pourrez plus y accéder, sauf nouvelle invitation.",
    newIntro:
      "Le nouveau compte a ses propres services, factures et contacts. Vous vous connectez avec le même mot de passe qu’auparavant.",
    open: "Ouvrir le compte",
  },
  contacts: {
    intro:
      "Les contacts peuvent se connecter avec leur propre mot de passe et faire ce que vous leur permettez. Ils peuvent aussi recevoir une copie de nos e-mails.",
    add: "Ajouter un contact",
    edit: "Modifier le contact",
    canSignIn: "Peut se connecter",
    canSignInHint: "Nous envoyons une invitation au contact, qui se connecte ensuite avec son propre mot de passe.",
    permissions: "Peut utiliser",
    copies: "Reçoit une copie des e-mails concernant",
    state: "Connexion",
    inviteAgain: "Inviter à nouveau",
    isPayer: "Les factures sont établies à ce nom",
    makePayer: "Facturer à ce nom",
    endPayer: "Facturer de nouveau au nom du compte",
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
