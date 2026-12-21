import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const campaigns: StaffTexts["campaigns"] = {
  intro:
    "Une campagne est un e-mail envoyé à de nombreux clients. Vous précisez par des conditions à qui il s’adresse, et il part par lots, que vous pouvez suspendre à tout moment.",
  none: "Aucune campagne pour l’instant.",
  add: "Nouvelle campagne",
  state: "État",
  starts: "Début",
  ends: "Fin",
  recipients: "Destinataires",
  nameHint: "Seule votre équipe le voit.",
  conditions: "Destinataires",
  conditionsHint:
    "Ce que vous laissez vide n’entre pas en compte. Si vous cochez plusieurs cases d’une liste, une seule suffit. Les comptes fermés ne reçoivent jamais d’e-mails.",
  status: "État",
  countries: "Pays",
  languages: "Langues",
  registeredFrom: "Inscrits à partir du",
  registeredUntil: "Inscrits jusqu’au",
  services: "Uniquement avec ces services",
  addService: "Ajouter une condition sur les services",
  domains: "Uniquement avec ces noms de domaine",
  addDomain: "Ajouter une condition sur les noms de domaine",
  fields: "Uniquement avec ces champs personnalisés",
  addField: "Ajouter une condition sur un champ personnalisé",
  field: "Champ",
  fieldIs: "Valeur",
  fieldsHint: "Sans valeur, toute saisie compte, et une case doit être cochée.",
  filledIn: "renseigné",
  quantityHint: "Zéro aux deux signifie : les clients qui n’en ont aucun.",
  atLeast: "Au moins",
  atMost: "Au plus",
  noLimit: "sans limite",
  cycles: "Périodes de facturation",
  fit: (count: Count) =>
    plural(count, {
      one: `${count.text} client remplit ces conditions actuellement.`,
      many: `${count.text} de clients remplissent ces conditions actuellement.`,
      other: `${count.text} clients remplissent ces conditions actuellement.`,
    }),
  everyone: "Tous les clients",
  portions: "Lots",
  portionsHint:
    "De petits lots ménagent le serveur de messagerie et laissent le temps d’arrêter l’envoi en cas de problème.",
  portion: "Clients à la fois",
  minutes: "Minutes jusqu’aux suivants",
  start: "Envoi",
  startHint:
    "Les destinataires sont fixés au début de la campagne. Ceux qui ferment leur compte ou ne veulent plus d’actualités avant leur tour sont laissés de côté.",
  at: "Date et heure",
  atHint: "Laissez vide pour commencer maintenant.",
  begin: "Commencer",
  steps: {
    withdraw: "Repasser en brouillon",
    pause: "Suspendre",
    resume: "Reprendre",
    cancel: "Arrêter définitivement",
    retry: "Renvoyer les e-mails en échec",
  },
  cancelQuestion: "Arrêter définitivement cette campagne ?",
  cancelConsequence:
    "Ceux qui n’ont pas encore reçu l’e-mail ne le recevront pas, et la campagne ne pourra pas reprendre.",
  progress: "Avancement",
  receipts: {
    waiting: "En attente",
    ordered: "En cours d’envoi",
    sent: "Envoyé",
    failed: "Échec",
    skipped: "Laissé de côté",
  },
  nobody: "Personne.",
  customer: "Client",
  error: "Raison",
  mail: "L’e-mail",
  copy: "Créer une copie",
  question: (name: string): string => `Supprimer ${name} ?`,
  consequence: "La liste des destinataires est supprimée en même temps. Les e-mails envoyés restent dans le journal.",
  followUps: {
    intro:
      "Ces e-mails partent d’eux-mêmes avec le travail quotidien, quelques jours avant ou après un évènement, et une seule fois pour chacun.",
    none: "Aucun message de suivi pour l’instant.",
    add: "Nouveau message de suivi",
    enabled: "Activé",
    off: "Désactivé",
    enabledHint: "Il vaut à partir du jour où vous l’activez ; rien de ce qui précède n’est rattrapé.",
    moment: "Quand",
    moments: {
      Registered: "Jours après l’inscription",
      Ordered: "Jours après une commande acceptée",
      Renewal: "Jours avant le renouvellement d’un service",
      Ended: "Jours après la fin d’un service",
    },
    days: "Jours",
    of: "Uniquement pour ces services",
    customers: "Uniquement pour ces clients",
    when: {
      Registered: (count: Count) =>
        plural(count, {
          one: `${count.text} jour après l’inscription`,
          many: `${count.text} de jours après l’inscription`,
          other: `${count.text} jours après l’inscription`,
        }),
      Ordered: (count: Count) =>
        plural(count, {
          one: `${count.text} jour après une commande`,
          many: `${count.text} de jours après une commande`,
          other: `${count.text} jours après une commande`,
        }),
      Renewal: (count: Count) =>
        plural(count, {
          one: `${count.text} jour avant un renouvellement`,
          many: `${count.text} de jours avant un renouvellement`,
          other: `${count.text} jours avant un renouvellement`,
        }),
      Ended: (count: Count) =>
        plural(count, {
          one: `${count.text} jour après la fin d’un service`,
          many: `${count.text} de jours après la fin d’un service`,
          other: `${count.text} jours après la fin d’un service`,
        }),
    },
    sent: "Envoyés",
    last: "Dernier envoi",
    consequence: "Plus aucun e-mail ne partira pour ce motif. Ceux qui ont été envoyés restent dans le journal.",
  },
};
