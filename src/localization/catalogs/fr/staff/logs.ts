import type { StaffTexts } from "../../en/staff/index.ts";

export const logs: StaffTexts["logs"] = {
  when: "Quand",
  activities: {
    what: "Quoi",
    who: "Qui",
    withKey: (key: string) => `Avec la clé « ${key} »`,
    customer: "Client",
    ofOne: "Seules les activités d’un client sont affichées.",
    ofPerson: "Seules les activités au sujet de la connexion d’une personne sont affichées.",
    ofKey: "Voici seulement ce que des programmes ont fait avec une clé d’API.",
    ofAll: "Afficher toutes les activités",
    admin: "Fait par",
  },
  calls: {
    intro:
      "Ce que whm a demandé aux panneaux, aux bureaux d’enregistrement et aux prestataires de paiement, et leurs réponses. Les mots de passe et les clés n’y figurent pas.",
    module: "Module",
    result: "Résultat",
    failed: "Échec",
    succeeded: "Réussi",
    request: "Requête",
    response: "Réponse",
  },
  mails: {
    intro:
      "Les e-mails sont conservés sans ce qu’ils ont de secret, comme les mots de passe et les liens de connexion.",
    subject: "Objet",
    to: "À",
    date: "Date",
    state: "État",
    sent: "Envoyé",
    waiting: "En cours d’envoi",
    failed: "Non envoyé",
    error: "Pourquoi il n’a pas été envoyé",
    toCustomer: "Aller à la fiche du client",
  },
  failures: {
    intro: "Des tâches que whm a abandonnées après plusieurs essais. Une fois la cause corrigée, faites-les reprendre.",
    none: "Aucune tâche n’a échoué.",
    task: "Tâche",
    trouble: "Cause de l’échec",
    fault: "Une erreur dans whm :",
    dismiss: "Abandonner",
    question: "Abandonner cette tâche ?",
    consequence: "Elle ne sera plus tentée. Ce qui reste nécessaire devra être fait à la main.",
  },
  daily: {
    title: "Travaux quotidiens",
    about:
      "Les factures, rappels, suspensions et renouvellements sont traités une fois par jour. Vous pouvez aussi lancer ce traitement maintenant. Rien n’est fait deux fois.",
    order: "Lancer maintenant",
    ordered: "C’est en cours. Ce qui échoue apparaîtra dans la liste ci-dessus.",
  },
};
