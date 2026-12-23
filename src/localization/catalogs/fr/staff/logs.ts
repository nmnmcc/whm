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
      returned: "Retourné",
      failed: "Non envoyé",
      withheld: "Retenu",
    },
    search: "Objet ou adresse",
    none: "Choisissez un e-mail pour le lire.",
    advice: {
      returned:
        "Il a été envoyé, mais un serveur de messagerie l’a retourné. Voici sa réponse. Personne n’a lu cet e-mail : demandez une autre adresse au client.",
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
      returned:
        "Un serveur de messagerie signale qu’un de vos e-mails n’a pas pu être remis. La raison figure maintenant auprès de cet e-mail.",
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
      file: "Cet e-mail n’a pas pu être pris en charge. Il est toujours dans la boîte aux lettres, et les autres n’attendent pas après lui. Réessayez une fois la cause disparue. Ou répondez-y dans la boîte aux lettres, supprimez-le là-bas et écartez cette entrée.",
      wsctl:
        "Une partie du travail quotidien a échoué. Le journal du programme donne les détails. Rien n’est fait deux fois.",
      store:
        "C’est la réponse du stockage d’objets. Vérifiez le compartiment et ses clés. Les fichiers restent où ils sont jusqu’à ce qu’ils puissent être déplacés.",
      backup:
        "La sauvegarde n’a pas pu être faite ou déposée. Vérifiez où vont les sauvegardes et que pg_dump est installé sur ce serveur. La suivante est faite demain.",
      prune:
        "La sauvegarde est faite, mais les anciennes n’ont pas pu être supprimées. C’est la réponse de l’endroit où elles vont. Vérifiez que wsctl peut y supprimer des fichiers. Un nouvel essai suit la prochaine sauvegarde.",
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
    history: "Déjà fait",
    parts: "Tâches",
    next: "Prochaine fois",
    /** Each as something to do. */
    tasks: {
      tax_rates: "Reprendre les taux de taxe publiés",
      exchange_rates: "Reprendre les taux de change de la Banque centrale européenne",
      reprice: "Mettre à jour les prix des domaines premium",
      meter: "Calculer la consommation du mois passé",
      invoice: "Émettre les factures",
      lapse: "Mettre fin aux attentes de paiements promis",
      charge: "Débiter les moyens de paiement enregistrés",
      warn_card: "Prévenir les clients de l’expiration de leur carte",
      forget_card: "Supprimer les cartes expirées",
      remind: "Envoyer les rappels et les relances",
      remind_quote: "Envoyer les rappels de devis en attente",
      late_fee: "Ajouter les pénalités de retard",
      give_up: "Annuler les factures impayées depuis longtemps",
      end: "Arrêter les services résiliés",
      last_day: "Arrêter les services à leur dernier jour",
      suspend: "Suspendre les services impayés",
      terminate: "Supprimer les services impayés",
      withdraw: "Annuler les commandes impayées",
      expire: "Faire expirer les domaines ou les passer en délai de grâce",
      extra_end: "Arrêter les options supplémentaires de domaines",
      notice: "Envoyer les avis d’expiration de domaines",
      renew: "Relancer les renouvellements de domaines payés",
      findings: "Signaler les écarts trouvés chez les bureaux d’enregistrement",
      look: "Examiner les domaines",
      rest: "Marquer les clients inactifs",
      tax_ids: "Vérifier à nouveau les numéros fiscaux",
      usage: "Interroger les serveurs sur l’utilisation de leurs services",
      follow_up: "Envoyer les messages de suivi",
      affiliate_month: "Envoyer les bilans mensuels aux affiliés",
      delete: "Supprimer les anciennes données",
      erase: "Effacer les comptes inactifs",
      sweep: "Supprimer les fichiers inutilisés",
      move: "Reprendre les déplacements de fichiers",
      backup: "Demander une sauvegarde",
    },
    some: (count: Count) =>
      plural(count, {
        one: `${count.text} tâche`,
        many: `${count.text} de tâches`,
        other: `${count.text} tâches`,
      }),
    choose: "Choisissez une entrée pour voir ce qui a été fait.",
    chooseTask: "Choisissez une tâche pour voir ce qu’elle a à faire maintenant.",
    allTasks: "Toutes les tâches",
    how: "Lancement",
    by: {
      hour: "Automatique",
      staff: (name: string) => `Par ${name}`,
      command: "En ligne de commande",
    },
    progress: {
      waiting: "Attend son tour",
      under_way: "En cours",
      broken_off: "Interrompu",
    },
    broken:
      "wsctl a été arrêté entre-temps. Ce qui a été lancé automatiquement ou depuis cette page reprend de lui-même.",
    took: "Durée",
    last: "Dernière fois",
    never: "Pas effectuée récemment",
    due: "À faire maintenant",
    dueNothing: "Il n’y a rien à faire pour le moment.",
    dueCount: (count: Count) =>
      plural(count, {
        one: `Il y a ${count.text} élément à traiter.`,
        many: `Il y a ${count.text} d’éléments à traiter.`,
        other: `Il y a ${count.text} éléments à traiter.`,
      }),
    dueFirst: (count: Count) => `Seuls les ${count.text} premiers éléments sont affichés.`,
    orderOne: "Effectuer cette tâche maintenant",
    order: "Tout effectuer maintenant",
    ordered: "Cela commence dans un instant.",
    about:
      "Les factures, rappels, suspensions et renouvellements sont traités une fois par jour. Vous pouvez aussi lancer maintenant l’ensemble ou une seule tâche. Rien n’est fait deux fois.",
    none: "Les tâches quotidiennes n’ont encore jamais été effectuées.",
    day: "Jour",
    ended: "Terminé",
    done: "Effectué",
    failed: "En échec",
    what: "Quoi",
    subject: "Pour",
    trouble: "Cause de l’échec",
    now: "À présent",
    nothing: "Il n’y avait rien à faire.",
    nothingYet: "Rien n’est encore fait.",
    doneCount: (count: Count) =>
      plural(count, {
        one: `${count.text} élément traité`,
        many: `${count.text} d’éléments traités`,
        other: `${count.text} éléments traités`,
      }),
    failedCount: (count: Count) =>
      plural(count, {
        one: `${count.text} élément en échec`,
        many: `${count.text} d’éléments en échec`,
        other: `${count.text} éléments en échec`,
      }),
    onlyFailed: "Seulement les échecs",
    late: "Les tâches quotidiennes n’ont pas été effectuées à l’heure prévue. wsctl fonctionne-t-il en permanence ? D’ici là, rien n’est facturé, relancé ni suspendu.",
    see: "Voir ce qui a été fait",
  },
  today: "Aujourd’hui",
  yesterday: "Hier",
  toList: "Toutes les entrées",
};
