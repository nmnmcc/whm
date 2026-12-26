import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const health: StaffTexts["health"] = {
  health: {
    well: "Tout est en ordre",
    fine: "En ordre",
    check: {
      ServerSilent: "Serveurs",
      DailyWorkLate: "Tâches quotidiennes",
      JobsWaiting: "Délai d’attente des tâches",
      MailsOnlyLogged: "Serveur de messagerie",
      MailsNotSent: "Envoi des e-mails",
      MailsReturned: "Remise des e-mails",
      WorkFailed: "Achèvement des tâches",
      SystemSilent: "Systèmes connectés",
      UseUnknown: "Consommation des services",
      FilesUnavailable: "Fichiers à télécharger",
      HookFailing: "Notifications",
      KeyEnding: "Clés d’API",
      SecretEnding: "Identifiants des connexions",
      TestMode: "Prestataires de paiement et bureaux d’enregistrement",
      BackupLate: "Sauvegardes",
      DiskFull: "Espace disque",
      MailServerClosed: "Accès au serveur de messagerie",
      SenderUnproven: "SPF et DMARC",
      ProxyUnknown: "Serveur web devant wsctl",
      ClocksApart: "Horloges",
      OneStepOnly: "Connexion en deux étapes avec accès complet",
      TaskHeldBack: "Limites des tâches quotidiennes",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `Serveur « ${name} » indisponible depuis le ${moment} : ${checks}`,
    DailyWorkLate: {
      never: "Tâches quotidiennes jamais effectuées ; ni factures, ni rappels, ni suspensions d’ici là",
      since: (moment: string) =>
        `Tâches quotidiennes effectuées pour la dernière fois le ${moment} ; ni factures, ni rappels, ni suspensions depuis`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} tâche en attente depuis le ${moment}`,
        many: `${jobs.text} tâches en attente, la plus ancienne depuis le ${moment}`,
        other: `${jobs.text} tâches en attente, la plus ancienne depuis le ${moment}`,
      }),
    MailsOnlyLogged: "Aucun serveur de messagerie ; e-mails uniquement dans le journal du programme",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail des 7 derniers jours non envoyé`,
        many: `${mails.text} e-mails des 7 derniers jours non envoyés`,
        other: `${mails.text} e-mails des 7 derniers jours non envoyés`,
      }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail des 7 derniers jours retourné`,
        many: `${mails.text} e-mails des 7 derniers jours retournés`,
        other: `${mails.text} e-mails des 7 derniers jours retournés`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} tâche en échec`,
        many: `${jobs.text} tâches en échec`,
        other: `${jobs.text} tâches en échec`,
      }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} ne répond pas ; ${calls.text} appel en échec en un jour`,
        many: `${name} ne répond pas ; ${calls.text} appels en échec en un jour`,
        other: `${name} ne répond pas ; ${calls.text} appels en échec en un jour`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        one: `Consommation de ${services.text} service inconnue depuis deux jours, non facturée tant que son serveur ne la communique pas`,
        many: `Consommation de ${services.text} services inconnue depuis deux jours, non facturée tant que leurs serveurs ne la communiquent pas`,
        other: `Consommation de ${services.text} services inconnue depuis deux jours, non facturée tant que leurs serveurs ne la communiquent pas`,
      }),
    FilesUnavailable: (files: Count) =>
      plural(files, {
        one: `${files.text} fichier impossible à télécharger`,
        many: `${files.text} de fichiers impossibles à télécharger`,
        other: `${files.text} fichiers impossibles à télécharger`,
      }),
    HookFailing: (name: string, moment: string) => `Notification « ${name} » non remise depuis le ${moment}`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `Clé d’API « ${name} » de ${owner} : expiration le ${moment}`,
      over: (name: string, owner: string, moment: string) => `Clé d’API « ${name} » de ${owner} expirée le ${moment}`,
    },
    SecretEnding: {
      soon: (name: string, day: string) => `Identifiants de ${name} : expiration le ${day}`,
      over: (name: string, day: string) => `Identifiants de ${name} expirés le ${day}`,
    },
    TestMode: (name: string) => `${name} en mode test`,
    BackupLate: {
      never: "Aucune sauvegarde ; une prévue chaque jour",
      since: (moment: string) => `Dernière sauvegarde le ${moment} ; une prévue chaque jour`,
    },
    TaskHeldBack: (task: string, count: string, limit: string) =>
      `${task} : ${count} éléments, limite ${limit} ; en attente de validation`,
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} compte d’administration avec accès complet protégé par le seul mot de passe`,
        many: `${admins.text} comptes d’administration avec accès complet protégés par le seul mot de passe`,
        other: `${admins.text} comptes d’administration avec accès complet protégés par le seul mot de passe`,
      }),
    DiskFull: (free: string, size: string) =>
      `Seulement ${free} libres sur ${size} sur le disque des fichiers de wsctl`,
    MailServerClosed: (server: string, detail: string) => `Pas d’accès au serveur de messagerie ${server} (${detail})`,
    SenderUnproven: (domain: string, records: string) => `Aucun enregistrement ${records} dans le DNS de ${domain}`,
    ProxyUnknown: "Serveur web devant wsctl absent de WSCTL_TRUSTED_PROXIES ; tous les visiteurs ont la même adresse",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        one: `Écart de ${seconds.text} seconde entre les horloges de wsctl et de sa base de données`,
        many: `Écart de ${seconds.text} secondes entre les horloges de wsctl et de sa base de données`,
        other: `Écart de ${seconds.text} secondes entre les horloges de wsctl et de sa base de données`,
      }),
    copy: "Copier en JSON",
    download: "Télécharger (JSON)",
    checkAgain: "Vérifier à nouveau",
    checked: "Tous les systèmes vérifiés",
    systems: "Systèmes connectés",
    part: "Composant",
    unasked: "Pas encore vérifié",
    day: "Dernières 24 heures",
    silent: (slots: Count) =>
      plural(slots, {
        one: `Aucune réponse pendant ${slots.text} demi-heure des dernières 24 heures`,
        many: `Aucune réponse pendant ${slots.text} de demi-heures des dernières 24 heures`,
        other: `Aucune réponse pendant ${slots.text} demi-heures des dernières 24 heures`,
      }),
    response: "Temps de réponse",
    checkedAt: "Dernière vérification",
    at: (server: string, part: string) => `${server} : ${part}`,
    wrong: "Problème",
    value: "Valeur",
    lastTime: "Dernière fois",
    waiting: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} en attente`,
        many: `${jobs.text} en attente`,
        other: `${jobs.text} en attente`,
      }),
    sized: (value: string, detail: string) => `${value}, ${detail}`,
    vitals: "Cette installation",
    engine: "Environnement d’exécution",
    commit: "Commit",
    disk: "Espace disque libre",
    ofDisk: (free: string, size: string) => `${free} sur ${size}`,
    dailyWork: "Dernières tâches quotidiennes",
    noDailyWork: "Jamais",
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
    noBackup: "Aucune",
    planBackups: "Configurer les sauvegardes",
    lastUpdate: "Dernière mise à jour",
    fromTo: (from: string | null, to: string) => (from === null ? `les extensions de ${to}` : `de ${from} à ${to}`),
    backupBefore: "Sauvegarde avant la dernière mise à jour",
  },
  first: {
    all: "Toutes les étapes",
    done: "Terminé",
    later: "Facultatif",
    open: "À faire",
    ready: "Aucune étape requise en attente",
    left: (steps: Count) =>
      plural(steps, {
        one: `${steps.text} étape requise en attente`,
        many: `${steps.text} étapes requises en attente`,
        other: `${steps.text} étapes requises en attente`,
      }),
    go: "Afficher les premières étapes",
    step: {
      company: "Entreprise",
      security: "Connexion en deux étapes",
      mail: "E-mails",
      taxes: "Taxes",
      currencies: "Autres devises",
      payment: "Moyens de paiement",
      server: "Serveurs",
      product: "Produits",
      registrar: "Bureaux d’enregistrement",
      extensions: "Extensions de domaine",
      colleagues: "Équipe",
      order: "Première commande",
    },
  },
};
