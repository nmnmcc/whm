/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { credit, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  common,
  credit,
  denial,
  document,
  entrance,
  machine: {
    title: "Maschine",
    reinstallQuestion: (name) => `${name} neu installieren`,
    reinstallConsequence: "Löscht alle Daten auf den Datenträgern; die Adresse bleibt",
  },
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
