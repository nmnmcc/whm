import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const logs: StaffTexts["logs"] = {
  when: "Quand",
  activities: {
    withKey: (key: string) => `Avec la clé « ${key} »`,
    ofOne: "Seules les activités d’un client sont affichées.",
    ofPerson: "Seules les activités au sujet de la connexion d’une personne sont affichées.",
    ofKey: "Voici seulement ce que des programmes ont fait avec une clé d’API.",
    ofAll: "Afficher celles de tous les clients",
    by: "Fait par",
    about: (customer: string) => `pour ${customer}`,
  },
  calls: {
    intro:
      "Ce que wsctl a demandé aux panneaux, aux bureaux d’enregistrement et aux prestataires de paiement, et leurs réponses. Les mots de passe et les clés n’y figurent pas.",
    module: "Module",
    result: "Résultat",
    failed: "Échec",
    succeeded: "Réussi",
    request: "Requête",
    response: "Réponse",
    search: "Chercher dans les échanges",
    none: "Choisissez une entrée pour voir l’échange.",
    advice:
      "La réponse dit pourquoi. Souvent, cela vient des accès enregistrés. Ce qui en dépend est retenté, puis apparaît parmi les tâches en échec.",
  },
  mails: {
    intro:
      "Les e-mails sont conservés sans ce qu’ils ont de secret, comme les mots de passe et les liens de connexion.",
    subject: "Objet",
    to: "À",
    date: "Date",
    state: "État",
    toCustomer: "Aller à la fiche du client",
    states: {
      sent: "Envoyé",
      failed: "Non envoyé",
      withheld: "Retenu",
    },
    search: "Objet ou adresse",
    none: "Choisissez un e-mail pour le lire.",
    advice: {
      failed:
        "Le serveur de messagerie ne l’a pas accepté. Si wsctl a abandonné, l’envoi peut être relancé parmi les tâches en échec.",
      withheld: "L’envoi était arrêté à ce moment-là. Il ne sera pas envoyé plus tard.",
    },
    rules: "Règles des e-mails",
    again: "Renvoyer",
    againIntro: (address: string) =>
      `Il part de nouveau à ${address}. Modifiez ce que vous voulez : l’e-mail du journal reste tel quel.`,
    sentAgain: "L’e-mail est reparti.",
  },
  incoming: {
    intro: "Tous les e-mails adressés aux services d’assistance, et ce qu’ils sont devenus.",
    search: "Objet ou expéditeur",
    from: "De",
    unknown: "Non indiqué",
    reason: "Raison",
    filter: "Filtre appliqué",
    ticket: "Demande",
    toTicket: "Aller à la demande",
    outcomes: {
      opened: "Nouvelle demande",
      answered: "Réponse",
      held: "En attente dans une demande",
      ignored: "Ignoré",
      refused: "Refusé",
    },
    reasons: {
      automatic: "Un programme l’a écrit, par exemple une réponse d’absence.",
      own: "Il provient de l’une de vos propres adresses.",
      filtered: "Il est indésirable.",
      too_many: "Trop d’e-mails sont arrivés de cette adresse en peu de temps.",
      dismissed: "Un membre de l’équipe l’a écarté.",
      unreadable: "Il est illisible.",
      too_large: "Il est trop volumineux.",
      no_sender: "Il n’indique pas qui l’a envoyé.",
      empty: "Il ne contient rien d’autre que ce qu’il cite.",
      no_department: "Aucun service d’assistance n’a l’adresse à laquelle il a été envoyé.",
      customers_only: "Ce service d’assistance n’accepte que les e-mails des clients.",
      replies_only: "Ce service d’assistance n’accepte les nouvelles demandes que sur le site.",
      ticket_closed: "La demande est fermée et les e-mails ne la rouvrent pas.",
    },
  },
  failures: {
    intro:
      "Des tâches que wsctl a abandonnées après plusieurs essais. Une fois la cause corrigée, faites-les reprendre.",
    none: "Aucune tâche n’a échoué.",
    dismiss: "Abandonner",
    question: "Abandonner cette tâche ?",
    consequence: "Elle ne sera plus tentée. Ce qui reste nécessaire devra être fait à la main.",
    retryAll: "Tout réessayer",
    retried: "Tout est relancé. Ce qui échoue reviendra ici.",
    about: (task: string, subject: string) => `${task} : ${subject}`,
    advice: {
      rule: "Modifiez ce qui s’y oppose, puis réessayez.",
      fault:
        "Une erreur s’est produite dans wsctl. Le journal du programme en donne la cause. Réessayez. Si elle revient, signalez-la.",
      panel: "C’est la réponse du serveur. Vérifiez qu’il fonctionne, que wsctl y a accès et que le compte existe.",
      registrar:
        "C’est la réponse du bureau d’enregistrement. Vérifiez votre solde et que wsctl peut utiliser votre compte.",
      processor:
        "C’est la réponse du prestataire de paiement. Vérifiez l’accès. La facture peut toujours être payée autrement.",
      accessPoint:
        "C’est la réponse du point d’accès. Vérifiez la clé chez lui, ainsi que les identifiants Peppol de votre entreprise et du compte.",
      authority:
        "C’est la réponse de l’administration fiscale. Tant qu’elle n’a pas confirmé le numéro, la taxe est facturée comme sans numéro.",
      rates:
        "La base de données de l’Union européenne n’a pas répondu. Les taux restent tels quels. Elle sera interrogée de nouveau demain.",
      mail: "C’est la réponse du serveur de messagerie. Vérifiez l’adresse et le compte depuis lequel wsctl envoie.",
      hook: "C’est la réponse de la destination du webhook. Vérifiez son adresse, et qu’elle accepte toujours ce que wsctl envoie. Chaque tentative figure sur la page du webhook.",
      plugin:
        "L’extension n’a pas terminé ce qu’elle fait ensuite. Ce qui s’est passé dans wsctl reste inchangé. Réessayez. Si l’erreur revient, signalez-la à l’équipe qui développe l’extension, avec ce qu’en dit le journal du programme.",
      mailbox:
        "C’est la réponse du serveur de messagerie. Les e-mails y attendent que wsctl puisse les lire. Vérifiez le compte.",
      wsctl:
        "Une partie du travail quotidien a échoué. Le journal du programme donne les détails. Rien n’est fait deux fois.",
      store:
        "C’est la réponse du stockage d’objets. Vérifiez le compartiment et ses clés. Les fichiers restent où ils sont jusqu’à ce qu’ils puissent être déplacés.",
      backup:
        "La sauvegarde n’a pas pu être faite ou déposée. Vérifiez où vont les sauvegardes et que pg_dump est installé sur ce serveur. La suivante est faite demain.",
    },
  },
  mistakes: {
    intro:
      "Quand quelque chose échoue dans wsctl lui-même, un code s’affiche. Vous le retrouvez ici. Le journal du programme en donne la cause, à la ligne qui porte le même code.",
    code: "Code",
    where: "Où",
    trace: "Trace",
  },
  daily: {
    days: "Jours",
    none: "Les tâches quotidiennes n’ont encore jamais été effectuées.",
    choose: "Choisissez un jour pour voir ce qui a été fait ce jour-là.",
    day: "Jour",
    ended: "Terminé",
    done: "Effectué",
    failed: "En échec",
    under: "En cours ou interrompu",
    what: "Quoi",
    subject: "Pour",
    trouble: "Cause de l’échec",
    now: "À présent",
    nothing: "Il n’y avait rien à faire.",
    doneCount: (count: Count) =>
      plural(count, {
        one: `${count.text} tâche effectuée`,
        many: `${count.text} de tâches effectuées`,
        other: `${count.text} tâches effectuées`,
      }),
    failedCount: (count: Count) =>
      plural(count, {
        one: `${count.text} tâche en échec`,
        many: `${count.text} de tâches en échec`,
        other: `${count.text} tâches en échec`,
      }),
    onlyFailed: "Seulement les échecs",
    late: "Les tâches quotidiennes n’ont pas été effectuées à l’heure prévue. wsctl fonctionne-t-il en permanence ? D’ici là, rien n’est facturé, relancé ni suspendu.",
    see: "Voir ce qui a été fait",
    about:
      "Les factures, rappels, suspensions et renouvellements sont traités une fois par jour. Vous pouvez aussi lancer ce traitement maintenant. Rien n’est fait deux fois.",
    order: "Lancer maintenant",
    ordered: "Cela commence dans un instant. Rouvrez cette page pour voir ce qui a été fait.",
  },
  today: "Aujourd’hui",
  yesterday: "Hier",
  toList: "Toutes les entrées",
};
