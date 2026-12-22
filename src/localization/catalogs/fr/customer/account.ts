import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    group: "Vos informations",
    title: "Profil",
    name: "Nom",
    nameHint: "Votre nom complet, tel que vous l’écrivez.",
    company: "Entreprise",
    phone: "Téléphone",
    hasAddress: "Indiquer une adresse",
    locked: "Contactez-nous si l’une de ces informations a changé :",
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
    languageHint: "Celle des e-mails, des factures et des devis de ce compte.",
    timeZone: "Fuseau horaire",
    timeZoneNone: "Celui de votre navigateur",
    reading: "Langue et fuseau horaire",
    news: "Actualités et offres",
    getsNews: "Vous les recevez",
    getsNoNews: "Vous ne les recevez pas",
    marketing: "Recevoir les actualités et les offres",
    credit: "Crédit",
    since: "Client depuis le",
  },
  email: {
    title: "Adresse e-mail",
    isConfirmed: "Confirmée",
    isUnconfirmed: "Pas encore confirmée",
    next: "Nouvelle adresse e-mail",
    hint: "Vous vous connecterez désormais avec cette adresse. Nous y enverrons un lien pour confirmer qu’elle est à vous.",
    save: "Changer l’adresse",
    done: "Votre adresse est changée. Veuillez la confirmer à l’aide du lien que nous y avons envoyé.",
  },
  address: {
    title: "Adresse pour nos e-mails",
    hint: "Tout ce qui concerne ce compte y est envoyé. Vous vous connectez toujours avec votre propre adresse, qui ne change pas.",
    save: "Changer l’adresse",
    done: "L’adresse est changée. Nous en avons informé l’ancienne.",
  },
  /** Above the two that follow. */
  connected: "Associé à votre connexion",
  identities: {
    title: "Autres services",
    intro:
      "Connectez-vous ici avec un compte que vous avez auprès de l’un de ces services. Si vous avez configuré une seconde étape, nous vous la demanderons toujours.",
    none: "Vous n’en avez encore associé aucun.",
    service: "Service",
    used: (used: string | null) => (used === null ? "Jamais utilisé" : `Dernière utilisation le ${used}`),
    disconnect: "Dissocier",
    question: (name: string) => `Dissocier ${name}?`,
    consequence: "Vous ne pourrez plus vous connecter avec. Votre mot de passe et vos passkeys restent inchangés.",
    connectHint: "Le service vous demandera ensuite de vous y connecter et de donner votre accord.",
    connect: "Associer",
  },
  applications: {
    title: "Applications",
    intro:
      "Vous vous connectez à ces applications de chez nous avec vos identifiants d’ici. Elles connaissent de vous ce que vous avez autorisé.",
    used: (allowed: string, used: string | null) =>
      used === null
        ? `autorisée le ${allowed}, jamais utilisée`
        : `autorisée le ${allowed}, dernière utilisation le ${used}`,
    open: "Ouvrir",
    withdraw: "Retirer",
    question: (name: string) => `Retirer l’autorisation de ${name} ?`,
    consequence: "La prochaine fois que vous vous y connecterez, la question vous sera de nouveau posée.",
  },
  consent: {
    asks: (name: string) => `${name} souhaite connaître :`,
    hint: "Vous vous y connectez avec vos identifiants d’ici. Vous pouvez retirer cette autorisation à tout moment dans « Connexion et sécurité ».",
    allow: "Autoriser",
    deny: "Annuler",
    going: "Un instant, s’il vous plaît…",
  },
  phonePin: {
    title: "Code téléphonique",
    isMade: "Créé",
    isMissing: "Pas encore créé",
    intro:
      "Notre équipe vous le demande quand vous nous appelez, pour s’assurer qu’il s’agit bien de vous. Nous ne le demandons jamais quand nous vous appelons, ni par e-mail.",
    show: "Afficher le code",
    make: "Créer un code",
    renew: "Créer un nouveau code",
  },
  mailKinds: {
    title: "Ce que nous y envoyons",
    none: "Uniquement le nécessaire",
    intro:
      "Les contacts reçoivent ce que vous choisissez pour chacun d’eux. Les e-mails sur les domaines arrivent toujours ici si aucun contact ne les reçoit. Ceux sur les mots de passe et la connexion vont toujours à la personne concernée.",
    kinds: "E-mails sur",
  },
  entryLinks: {
    title: "Liens qui vous connectent",
    isAllowed: "Autorisés",
    isForbidden: "Non autorisés",
    intro: (company: string) =>
      `D’autres sites de ${company}, un portail par exemple, peuvent ouvrir ce compte sans vous redemander de mot de passe.`,
    allow: "Autoriser ces liens",
  },
  owner: {
    group: "Le compte",
    title: "Céder le compte",
    isYours: "Le compte vous appartient",
    intro:
      "La personne à qui vous cédez le compte décide ensuite de tout. Vous y restez comme contact, avec tous les droits.",
    nobody:
      "Ajoutez d’abord aux contacts la personne qui doit reprendre le compte. Vous pourrez le lui céder dès qu’elle aura accepté l’invitation.",
    next: "Nouveau titulaire",
    save: "Céder le compte",
  },
  person: {
    title: "Vous",
    nameAndLanguage: "Nom et langue",
    name: "Votre nom",
    nameHint: "C’est ainsi que vous voient les autres personnes de vos comptes et notre équipe.",
    languageHint: "Celle de ces pages et des e-mails au sujet de votre connexion.",
    removeTitle: "Supprimer votre accès",
    isRemovable: "Possible, car vous n’êtes dans aucun compte",
    removeHint:
      "Nous oublions alors votre nom, votre adresse et votre mot de passe. Ce n’est possible que si aucun compte ne vous appartient et que vous n’êtes dans aucun autre.",
    removeQuestion: "Supprimer votre accès ?",
    removeConsequence: "Cette action est irréversible.",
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
    invite: "Inviter quelqu’un",
    inviteHint:
      "Nous envoyons un lien à cette personne. Elle se connecte avec son propre mot de passe et indique elle-même son nom. Vous pouvez modifier ses droits à tout moment.",
    sendInvitation: "Envoyer l’invitation",
    canSignIn: "Peut se connecter",
    canSignInHint: "Nous envoyons une invitation au contact, qui se connecte ensuite avec son propre mot de passe.",
    permissions: "Peut utiliser",
    inDetail: "En détail",
    copies: "Reçoit une copie des e-mails concernant",
    state: "Connexion",
    twoStep: "Connexion en deux étapes",
    inviteAgain: "Inviter à nouveau",
    invited: "L’invitation est partie.",
    isPayer: "Nom sur les factures",
    makePayer: "Facturer à ce nom",
    endPayer: "Facturer de nouveau au nom du compte",
    lastLogin: "Dernière connexion",
    never: "Jamais",
    none: "Personne d’autre que vous n’est encore dans ce compte.",
    question: (name: string) => `Supprimer ${name} ?`,
    consequence: "Le contact ne pourra plus se connecter et ne recevra plus d’e-mails.",
  },
  mails: {
    intro: "Les e-mails que nous vous avons envoyés, à vous et à vos contacts.",
    subject: "Objet",
    to: "À",
    kind: "Catégorie",
    search: "Chercher un objet ou une adresse",
    date: "Date",
  },
  files: {
    intro: "Les fichiers que nous conservons pour vous, comme les contrats.",
    file: "Fichier",
    added: "Ajouté le",
    empty: "Aucun fichier pour vous pour l’instant.",
  },
};
