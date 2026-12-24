import type { CustomerTexts } from "../../en/customer/index.ts";

/** The texts of the pages about the projects of the customer. */
export const projects: CustomerTexts["projects"] = {
  title: "Projet",
  state: "Statut",
  progress: "Avancement",
  empty: "Aucun projet",
  noFiles: "Aucun fichier",
  all: "Tous",
  open: "En cours",
  done: "Terminés",
  begin: "Début",
  fee: "Coût",
  upload: "Envoyer",
  source: "Origine",
  confirm: "Confirmer",
  giveBack: "Renvoyer",
  note: "Remarque",
  reply: "Message",
  hourly: (price) => `${price} par heure`,
  forTime: (price, hours) => `${price}, ${hours}`,
  ofLimit: (sofar, limit) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number) => `Demande ${number}`,
  settled: "Tâche terminée",
  handedBack: "Retour à l’équipe",
};
