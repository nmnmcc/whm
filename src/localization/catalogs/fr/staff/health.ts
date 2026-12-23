import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const health: StaffTexts["health"] = {
  health: {
    well: "Tout ce que wsctl vérifie est en ordre.",
    fine: "Ce qui est en ordre",
    check: {
      ServerSilent: "Les serveurs sont disponibles",
      DailyWorkLate: "Les tâches quotidiennes sont effectuées",
      JobsWaiting: "Les tâches sont traitées à temps",
      MailsOnlyLogged: "Un serveur de messagerie est configuré",
      MailsNotSent: "Les e-mails partent",
      MailsReturned: "Les e-mails arrivent",
      WorkFailed: "Aucune tâche n’a été abandonnée",
      SystemSilent: "Les autres systèmes répondent",
      UseUnknown: "La consommation des services est connue",
      HookFailing: "Les notifications arrivent",
      KeyEnding: "Aucune clé d’API n’arrive à expiration",
      TestMode: "Les prestataires de paiement et les bureaux d’enregistrement fonctionnent en réel",
      BackupLate: "Les sauvegardes sont faites",
      DiskFull: "Il reste de la place sur le disque",
      MailServerClosed: "wsctl a accès au serveur de messagerie",
      SenderUnproven: "Les domaines des expéditeurs ont SPF et DMARC",
      ProxyUnknown: "Le serveur web placé devant wsctl est connu",
      ClocksApart: "Les horloges de wsctl et de sa base de données concordent",
      OneStepOnly: "Les comptes à accès complet se connectent en deux étapes",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `wsctl n’arrive pas à joindre le serveur « ${name} » depuis le ${moment} : ${checks}.`,
    DailyWorkLate: {
      never:
        "Les tâches quotidiennes n’ont jamais été effectuées. D’ici là, rien n’est facturé, relancé ni suspendu. wsctl fonctionne-t-il en permanence ?",
      since: (moment: string) =>
        `Les tâches quotidiennes ont été effectuées pour la dernière fois le ${moment}. D’ici la prochaine fois, rien n’est facturé, relancé ni suspendu. wsctl fonctionne-t-il en permanence ?`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} tâche attend depuis le ${moment}. wsctl fonctionne-t-il en permanence ?`,
        many: `${jobs.text} tâches attendent, la plus ancienne depuis le ${moment}. wsctl fonctionne-t-il en permanence ?`,
        other: `${jobs.text} tâches attendent, la plus ancienne depuis le ${moment}. wsctl fonctionne-t-il en permanence ?`,
      }),
    MailsOnlyLogged:
      "Aucun serveur de messagerie n’est configuré. Les e-mails sont seulement écrits dans le journal du programme. Ajoutez un compte de messagerie qui envoie, ou demandez à la personne qui exploite wsctl de définir WSCTL_SMTP_HOST.",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail des sept derniers jours n’est pas parti.`,
        many: `${mails.text} e-mails des sept derniers jours ne sont pas partis.`,
        other: `${mails.text} e-mails des sept derniers jours ne sont pas partis.`,
      }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail des sept derniers jours a été retourné.`,
        many: `${mails.text} e-mails des sept derniers jours ont été retournés.`,
        other: `${mails.text} e-mails des sept derniers jours ont été retournés.`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} tâche a été abandonnée.`,
        many: `${jobs.text} tâches ont été abandonnées.`,
        other: `${jobs.text} tâches ont été abandonnées.`,
      }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} n’a pas répondu la dernière fois, et ${calls.text} fois en un jour.`,
        many: `${name} n’a pas répondu la dernière fois, et ${calls.text} fois en un jour.`,
        other: `${name} n’a pas répondu la dernière fois, et ${calls.text} fois en un jour.`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        one: `Depuis deux jours, la consommation de ${services.text} service facturé à l’usage est inconnue. Elle ne pourra être facturée que lorsque son serveur l’aura communiquée.`,
        many: `Depuis deux jours, la consommation de ${services.text} services facturés à l’usage est inconnue. Elle ne pourra être facturée que lorsque leurs serveurs l’auront communiquée.`,
        other: `Depuis deux jours, la consommation de ${services.text} services facturés à l’usage est inconnue. Elle ne pourra être facturée que lorsque leurs serveurs l’auront communiquée.`,
      }),
    HookFailing: (name: string, moment: string) => `La notification « ${name} » n’arrive plus depuis le ${moment}.`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `La clé d’API « ${name} » de ${owner} expire le ${moment}. À partir de là, les programmes qui l’utilisent ne pourront plus rien faire. Remplacez-la à temps.`,
      over: (name: string, owner: string, moment: string) =>
        `La clé d’API « ${name} » de ${owner} a expiré le ${moment}. Les programmes qui l’utilisent ne peuvent rien faire. Remplacez-la, ou supprimez-la si personne n’en a plus besoin.`,
    },
    TestMode: (name: string) => `${name} est en mode test. Rien de ce qui y passe n’est réel.`,
    BackupLate: {
      never: "wsctl n’a encore fait aucune sauvegarde, alors qu’il doit en faire une chaque jour.",
      since: (moment: string) => `La dernière sauvegarde a été faite le ${moment}. Il doit y en avoir une chaque jour.`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} compte d’administration a un accès complet et n’est protégé que par un mot de passe.`,
        many: `${admins.text} comptes d’administration ont un accès complet et ne sont protégés que par un mot de passe.`,
        other: `${admins.text} comptes d’administration ont un accès complet et ne sont protégés que par un mot de passe.`,
      }),
    DiskFull: (free: string, size: string) =>
      `Il ne reste que ${free} sur ${size} sur le disque où se trouvent les fichiers de wsctl. Une fois le disque plein, plus aucun fichier ne peut être envoyé, et une base de données sur ce même disque s’arrête.`,
    MailServerClosed: (server: string, detail: string) =>
      `wsctl n’a pas accès au serveur de messagerie ${server} (${detail}). L’envoi de chaque e-mail est retenté pendant environ trois heures. Demandez à la personne qui exploite wsctl de vérifier WSCTL_SMTP_HOST et les variables associées.`,
    SenderUnproven: (domain: string, records: string) =>
      `Le DNS de ${domain}, d’où viennent des e-mails, n’a pas d’enregistrement pour ${records}. D’autres serveurs de messagerie peuvent refuser ces e-mails ou les traiter comme indésirables.`,
    ProxyUnknown:
      "WSCTL_TRUSTED_PROXIES ne désigne pas le serveur web placé devant wsctl. Toutes les visites semblent venir d’une seule adresse, si bien que quelques échecs de connexion bloquent tout le monde. Demandez à la personne qui exploite wsctl de définir cette variable.",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        one: `Les horloges de wsctl et de sa base de données ont ${seconds.text} seconde d’écart. L’une des deux est fausse, ce qui fausse les codes de connexion, les liens et les heures des tâches. Réglez les deux machines sur l’heure du réseau.`,
        many: `Les horloges de wsctl et de sa base de données ont ${seconds.text} secondes d’écart. L’une des deux est fausse, ce qui fausse les codes de connexion, les liens et les heures des tâches. Réglez les deux machines sur l’heure du réseau.`,
        other: `Les horloges de wsctl et de sa base de données ont ${seconds.text} secondes d’écart. L’une des deux est fausse, ce qui fausse les codes de connexion, les liens et les heures des tâches. Réglez les deux machines sur l’heure du réseau.`,
      }),
    copy: "Copier en JSON",
    download: "Télécharger (JSON)",
    vitals: "Sur quoi wsctl fonctionne",
    engine: "Fonctionne avec",
    commit: "Commit",
    disk: "Libre sur le disque",
    ofDisk: (free: string, size: string) => `${free} sur ${size}`,
    dailyWork: "Dernières tâches quotidiennes",
    noDailyWork: "Pas encore effectuées",
    database: "Taille de la base de données",
    attachments: "Pièces jointes",
    files: (files: Count, size: string) =>
      plural(files, {
        one: `${files.text} fichier, ${size}`,
        many: `${files.text} fichiers, ${size}`,
        other: `${files.text} fichiers, ${size}`,
      }),
    jobs: "Tâches en attente",
    lastBackup: "Dernière sauvegarde",
    noBackup: "Aucune pour l’instant",
    lastUpdate: "Dernière mise à jour",
    fromTo: (from: string | null, to: string) => (from === null ? `les extensions de ${to}` : `de ${from} à ${to}`),
    backupBefore: "Sauvegarde faite avant",
    backups: {
      unplanned:
        "wsctl ne fait aucune sauvegarde tant que leur destination n’est pas définie. D’ici là, incluez la base de données, le répertoire des pièces jointes et la clé secrète dans les vôtres.",
      planned:
        "Une sauvegarde de wsctl contient la base de données et les pièces jointes qui se trouvent sur sa machine. La clé secrète n’en fait pas partie. Conservez-en une copie ailleurs.",
      plan: "Configurer les sauvegardes",
    },
  },
  first: {
    intro:
      "D’une installation vide à la première commande. Une étape est terminée dès que son objet existe, et vous pouvez revenir à chacune plus tard.",
    all: "Toutes les étapes",
    done: "Terminé",
    later: "Selon vos besoins",
    open: "À faire",
    ready: "Vos clients peuvent venir. Tout ce dont ils ont besoin est là.",
    left: (steps: Count) =>
      plural(steps, {
        one: `Il reste ${steps.text} étape avant que vos clients puissent venir.`,
        many: `Il reste ${steps.text} étapes avant que vos clients puissent venir.`,
        other: `Il reste ${steps.text} étapes avant que vos clients puissent venir.`,
      }),
    go: "Afficher les premiers pas",
    step: {
      company: {
        title: "L’entreprise",
        text: "Son nom, son adresse et son adresse e-mail figurent sur les factures et dans les e-mails.",
      },
      security: {
        title: "Une deuxième étape de connexion",
        text: "Un accès complet devrait exiger plus qu’un mot de passe avant que les identifiants de vos serveurs se trouvent ici.",
      },
      mail: {
        title: "Les e-mails",
        text: "Le compte ou le serveur par lequel wsctl envoie ses e-mails. Un test montre s’ils arrivent.",
      },
      taxes: {
        title: "Les taxes",
        text: "Seulement si vous en facturez : activez-les dans les paramètres et ajoutez une règle pour chaque taxe.",
      },
      currencies: {
        title: "D’autres devises",
        text: "Les prix peuvent être indiqués en plusieurs devises. Celle de l’installation existe déjà.",
      },
      payment: {
        title: "Un moyen de paiement",
        text: "Au moins un moyen de paiement pour vos clients. D’autres peuvent suivre à tout moment.",
      },
      server: {
        title: "Un serveur",
        text: "Si un panneau doit créer les comptes. Sans serveur, votre équipe le fait à la main.",
      },
      product: {
        title: "Un produit",
        text: "Ce que vous vendez, avec son prix. Il est aussitôt dans la boutique.",
      },
      registrar: {
        title: "Un bureau d’enregistrement",
        text: "Si vous vendez des domaines. Sans lui, votre équipe enregistre chacun d’eux à la main.",
      },
      extensions: {
        title: "Les extensions de domaine",
        text: "Chaque extension que vous vendez, avec ses prix.",
      },
      colleagues: {
        title: "L’équipe",
        text: "Un rôle définit ce qu’une personne peut voir et faire. Chaque membre reçoit un e-mail pour choisir un mot de passe.",
      },
      order: {
        title: "La première commande",
        text: "Commandez quelque chose dans votre propre boutique et payez en mode test, pour voir ce que verront vos clients.",
      },
    },
  },
};
