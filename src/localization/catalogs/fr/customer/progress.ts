import type { CustomerTexts } from "../../en/customer/index.ts";

export const progress: CustomerTexts["progress"] = {
  title: "Avancement",
  task: "Tâche",
  by: "Par",
  steps: { payment: "Paiement", review: "Vérification", done: "Terminé" },
  payment: (amount) => `Paiement de ${amount}`,
  review: (order) => `Vérification de la commande ${order}`,
  domain: (target) => `Pointage du domaine vers ${target}`,
  waiting: "Pas commencé",
  missing: "Manquant",
  underWay: "En cours",
  done: "Terminé",
};
