/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { metering } from "./metering.ts";
import { activity, credit, device, invoice, objection, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  activity,
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "Machine",
    reinstallQuestion: (name) => `Réinstaller ${name}`,
    reinstallConsequence: "Efface toutes les données des disques ; l’adresse est conservée",
  },
  metering,
  network: {
    availability: "Disponibilité sur 90 jours",
    fine: "Aucune panne",
    on: (state, days) => `${state} : ${days}`,
  },
  objection,
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
