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
  security: {
    title: "Connexion et sécurité",
    demanded: "Veuillez d’abord configurer une deuxième étape. Sans elle, vous ne pouvez rien utiliser d’autre ici.",
    ready: "Votre deuxième étape est configurée.",
    goOn: "Continuer",
    password: {
      title: "Mot de passe",
      current: "Mot de passe actuel",
      next: "Nouveau mot de passe",
      save: "Modifier le mot de passe",
      done: "Votre mot de passe est changé. Tous les autres appareils ont été déconnectés.",
    },
    second: {
      title: "Connexion en deux étapes",
      isOn: "En plus de votre mot de passe, l’un des éléments ci-dessous vous est demandé à chaque connexion.",
      isOff:
        "Si vous configurez l’un des éléments ci-dessous, personne ne peut se connecter avec votre seul mot de passe.",
    },
    totp: {
      title: "Application d’authentification",
      isOn: "Une application d’authentification est configurée.",
      isOff: "Une application de votre téléphone qui affiche un nouveau code toutes les 30 secondes.",
      start: "Configurer une application d’authentification",
      scan: "Scannez ce code avec l’application d’authentification de votre téléphone, ou saisissez la clé indiquée en dessous.",
      picture: "Code pour votre application d’authentification",
      key: "Clé",
      confirm: "Pour confirmer, saisissez le code affiché et votre mot de passe.",
      turnOn: "Activer",
      turnOff: "Retirer l’application d’authentification",
    },
    passkeys: {
      title: "Clés d’accès",
      intro:
        "Votre téléphone, votre ordinateur ou une clé de sécurité peut conserver une clé d’accès. Elle vous permet aussi de vous connecter sans mot de passe.",
      name: "Nom",
      nameHint: "Pour la distinguer des autres, par exemple « Ordinateur du bureau ».",
      password: "Votre mot de passe",
      add: "Ajouter une clé d’accès",
      added: "La clé d’accès est ajoutée.",
      since: "Ajoutée",
      used: "Dernière utilisation",
      never: "Jamais",
      which: "Clé d’accès",
      remove: "Retirer la clé d’accès",
      removeTitle: "Retirer une clé d’accès",
    },
    codes: {
      title: "Codes de récupération",
      fresh: "Vos codes de récupération",
      freshHint:
        "Conservez-les en lieu sûr, séparément de votre mot de passe. Chacun vous permet de vous connecter une fois si vous avez perdu tout le reste. Nous ne les afficherons plus.",
      kept: "Je les ai conservés",
      renew: "Créer de nouveaux codes",
      renewHint: "Vos codes actuels ne seront plus valables.",
      left: "Codes restants",
      intro: "Pour le jour où vous auriez perdu tout le reste. Chacun fonctionne une seule fois.",
    },
  },
};
