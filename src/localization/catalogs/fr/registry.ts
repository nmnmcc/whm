import type { RegistryWords } from "../en/registry.ts";

export const registry: RegistryWords = {
  person: {
    givenName: "Prénom",
    givenNameHint: "Si vous n’avez qu’un seul nom, indiquez-le ici.",
    familyName: "Nom de famille",
    organization: "Organisation",
    email: "Adresse e-mail",
    phone: "Téléphone",
    phoneHint: "Avec + et l’indicatif du pays.",
  },
  part: {
    contacts: "Modifier les contacts",
    hosts: "Serveurs de noms propres",
  },
  back: (domain) => `Retour à ${domain}`,
  title: {
    contacts: (domain) => `Contacts de ${domain}`,
    hosts: (domain) => `Serveurs de noms sous ${domain}`,
  },
  contacts: {
    hint: "Le registre détient ces données. Si le nom, l’organisation ou l’adresse e-mail du titulaire change, il peut demander l’accord de l’ancien et du nouveau titulaire, et bloquer les transferts du domaine pendant 60 jours.",
    role: {
      registrant: "Titulaire",
      admin: "Contact administratif",
      tech: "Contact technique",
      billing: "Contact de facturation",
    },
    other: {
      admin: "Une autre personne s’occupe de l’administration",
      tech: "Une autre personne s’occupe de la technique",
      billing: "Une autre personne s’occupe de la facturation",
    },
    saved: "Les contacts sont modifiés.",
  },
  verification: {
    waiting: (email) =>
      `L’adresse e-mail ${email} n’est pas encore confirmée. Le bureau d’enregistrement y a envoyé un message contenant un lien. Si ce lien n’est pas suivi dans les 15 jours, le domaine cesse de fonctionner.`,
    changing:
      "Un changement de titulaire attend l’accord de l’ancien ou du nouveau titulaire. Tous deux ont reçu un message à ce sujet.",
    resend: "Renvoyer le message",
    sent: "Le message est en route.",
  },
  hosts: {
    hint: (example) =>
      `Des serveurs de noms qui portent le nom du domaine lui-même, comme ${example}. Les autres ne les trouvent que si le registre connaît leurs adresses.`,
    none: "Il n’y en a pas encore.",
    name: "Nom",
    addresses: "Adresses",
    add: "Déclarer un serveur de noms",
    label: (domain) => `Nom avant .${domain}`,
    labelHint: "S’il est déjà déclaré, il reçoit les nouvelles adresses.",
    addressLines: "Adresses IP, une par ligne",
    addressHint: "IPv4 ou IPv6, par exemple 203.0.113.10 et 2001:db8::10.",
    saved: "Le registre connaît maintenant ce serveur de noms.",
    question: (host) => `Supprimer ${host} ?`,
    consequence: "Les domaines qui l’utilisent ne seront plus joignables.",
    removal: "Supprimer un serveur de noms",
    noList: "Le bureau d’enregistrement n’en tient pas de liste. Veuillez donc saisir le nom de celui à supprimer.",
    removed: "Le serveur de noms est supprimé.",
  },
  release: {
    title: "Changement de prestataire",
    hint: "Les domaines du Royaume-Uni sont remis au tag du nouveau prestataire. Celui-ci nous quitte alors immédiatement, et nous ne pouvons plus rien y modifier.",
    tag: "Tag du nouveau prestataire",
    tagHint: "Le nouveau prestataire vous l’indique. On l’appelle aussi « IPS tag ».",
    send: (domain) => `Remettre ${domain}`,
  },
  removal: {
    title: "Suppression du domaine",
    hint: "Un domaine dont vous n’avez plus besoin expire de lui-même s’il n’est pas renouvelé. Il n’est à supprimer que s’il doit disparaître avant.",
    remove: "Supprimer le domaine",
    question: (domain) => `Supprimer définitivement ${domain} ?`,
    consequence:
      "Les sites et la messagerie sous ce nom cessent aussitôt de fonctionner, et quelqu’un d’autre peut l’enregistrer. Ce qui a été payé n’est pas remboursé.",
  },
};
