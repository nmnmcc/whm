import type { StaffTexts } from "../../en/staff/index.ts";

export const views: StaffTexts["views"] = {
  save: "Enregistrer cette vue",
  add: "Enregistrer la vue",
  edit: "Modifier la vue",
  name: "Nom",
  conditions: "Conditions",
  condition: "Condition",
  value: "Valeur",
  more: "Nouvelle condition",
  others: "Aussi limitée à un seul élément, par exemple un client",
  matches: "Résultats",
  readers: "Visible par",
  reader: { Self: "Moi uniquement", Everyone: "Toute l’équipe", Role: "Un rôle" },
  role: "Rôle",
  watch: "M’avertir par e-mail des nouveautés",
  watchHint: "Une fois par heure au plus",
  question: (name) => `Supprimer la vue « ${name} »`,
  consequence: "Les éléments qu’elle contient sont conservés",
};
