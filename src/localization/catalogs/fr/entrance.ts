import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "Connexion",
    email: "Adresse e-mail",
    password: "Mot de passe",
    code: "Code de votre application d’authentification",
    codeHint: "Six chiffres qui changent toutes les 30 secondes.",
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
    save: "Enregistrer le mot de passe",
    done: "Votre nouveau mot de passe est enregistré. Vous pouvez maintenant vous connecter.",
  },
  security: {
    title: "Connexion et sécurité",
    password: {
      title: "Mot de passe",
      current: "Mot de passe actuel",
      next: "Nouveau mot de passe",
      save: "Modifier le mot de passe",
      done: "Votre mot de passe est changé. Tous les autres appareils ont été déconnectés.",
    },
    totp: {
      title: "Connexion en deux étapes",
      isOn: "Un code de votre application d’authentification vous est demandé à chaque connexion.",
      isOff: "Avec une application d’authentification, personne ne peut se connecter avec votre seul mot de passe.",
      start: "Configurer une application d’authentification",
      scan: "Scannez ce code avec l’application d’authentification de votre téléphone, ou saisissez la clé indiquée en dessous.",
      picture: "Code pour votre application d’authentification",
      key: "Clé",
      confirm: "Pour confirmer, saisissez le code affiché et votre mot de passe.",
      turnOn: "Activer",
      turnOff: "Désactiver",
      turnOffHint: "Saisissez votre mot de passe pour la désactiver.",
    },
  },
};
