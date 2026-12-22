import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "Connexion",
    email: "Adresse e-mail",
    password: "Mot de passe",
    code: "Code",
    codeHint:
      "Les six chiffres affichés par votre application d’authentification, ou l’un de vos codes de récupération.",
    recoveryHint: "Si vous n’avez pas votre clé d’accès sous la main : l’un de vos codes de récupération.",
    secondTitle: "Encore une étape",
    orPasskey: "Utiliser une clé d’accès",
    withPasskey: "Se connecter avec une clé d’accès",
    forgotten: "Mot de passe oublié ?",
    register: "Créer un compte",
  },
  forgotten: {
    title: "Mot de passe oublié ?",
    intro: "Saisissez votre adresse e-mail : nous vous enverrons un lien pour choisir un nouveau mot de passe.",
    send: "Envoyer le lien",
    sent: "Si un compte existe pour cette adresse, le lien a été envoyé. Il est valable une heure.",
  },
  choose: {
    title: "Choisir un mot de passe",
    password: "Nouveau mot de passe",
    hint: (least: string) =>
      `Au moins ${least} caractères. Quelques mots que vous seriez seul·e à assembler se retiennent facilement et se devinent difficilement.`,
    strength: {
      weak: "Solidité : faible",
      fair: "Solidité : moyenne",
      good: "Solidité : bonne",
      strong: "Solidité : excellente",
    },
    save: "Enregistrer le mot de passe",
    done: "Votre nouveau mot de passe est enregistré. Vous pouvez maintenant vous connecter.",
  },
  confirm: {
    title: "Confirmez que c’est bien vous",
    intro:
      "Ce que vous vous apprêtez à faire doit venir de vous avec certitude. Nous ne le redemandons pas pendant les dix minutes qui suivent.",
    confirm: "Confirmer",
    nothing:
      "Votre connexion s’est faite d’une autre manière, et vous n’avez ici ni mot de passe ni clé d’accès. Veuillez vous reconnecter, puis recommencer ce que vous vouliez faire.",
    again: "Se reconnecter",
  },
  security: {
    title: "Connexion et sécurité",
    how: "Votre connexion",
    demanded: "Veuillez d’abord configurer une deuxième étape. Sans elle, vous ne pouvez rien utiliser d’autre ici.",
    ready: "Votre deuxième étape est configurée.",
    goOn: "Continuer",
    password: {
      title: "Mot de passe",
      isSet: "Défini",
      isMissing: "Pas encore défini",
      next: "Nouveau mot de passe",
      save: "Modifier le mot de passe",
      done: "Votre mot de passe est changé. Tous les autres appareils ont été déconnectés.",
    },
    second: {
      isOn: "La connexion en deux étapes est activée : en plus de votre mot de passe, votre application d’authentification, une clé d’accès ou un code de récupération vous est demandé.",
      isOff:
        "La connexion en deux étapes est désactivée. Avec une application d’authentification ou une clé d’accès, personne ne peut se connecter avec votre seul mot de passe.",
    },
    totp: {
      title: "Application d’authentification",
      isOn: (day: string) => `Activée depuis le ${day}`,
      isOff: "Désactivée",
      intro: "Une application de votre téléphone qui affiche un nouveau code toutes les 30 secondes.",
      start: "Configurer une application d’authentification",
      scan: "Scannez ce code avec l’application d’authentification de votre téléphone, ou saisissez la clé indiquée en dessous.",
      picture: "Code pour votre application d’authentification",
      key: "Clé",
      confirm: "Pour confirmer, saisissez le code affiché.",
      turnOn: "Activer",
      turnOff: "Retirer l’application d’authentification",
      question: "Retirer l’application d’authentification ?",
      consequence: "Ses codes ne seront plus valables ici.",
    },
    passkeys: {
      title: "Clés d’accès",
      none: "Aucune",
      about: (added: string, used: string | null) =>
        used === null
          ? `Ajoutée le ${added}, jamais utilisée`
          : `Ajoutée le ${added}, utilisée pour la dernière fois le ${used}`,
      intro:
        "Votre téléphone, votre ordinateur ou une clé de sécurité peut conserver une clé d’accès. Elle vous permet aussi de vous connecter sans mot de passe.",
      name: "Nom",
      nameHint: "Pour la distinguer des autres, par exemple « Ordinateur du bureau ».",
      add: "Ajouter une clé d’accès",
      added: "La clé d’accès est ajoutée.",
      remove: "Retirer",
      question: (name) => `Retirer la clé d’accès ${name} ?`,
      consequence: "Plus personne ne pourra se connecter avec elle.",
    },
    codes: {
      title: "Codes de récupération",
      fresh: "Vos codes de récupération",
      freshHint:
        "Conservez-les en lieu sûr, séparément de votre mot de passe. Chacun vous permet de vous connecter une fois si vous avez perdu tout le reste. Nous ne les afficherons plus.",
      kept: "Je les ai conservés",
      renew: "Créer de nouveaux codes",
      question: "Créer de nouveaux codes ?",
      consequence: "Vos codes actuels ne seront plus valables.",
      left: (codes: string) => `Il en reste ${codes}`,
      intro: "Pour le jour où vous auriez perdu tout le reste. Chacun fonctionne une seule fois.",
    },
  },
};
