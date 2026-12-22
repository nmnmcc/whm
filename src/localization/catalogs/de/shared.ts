/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { credit, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { modules } from "./settings.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  bankTransfer: modules.bankTransfer,
  common,
  credit,
  denial,
  document,
  entrance,
  machine: {
    title: "Maschine",
    reinstallQuestion: (name) => `${name} neu installieren?`,
    reinstallConsequence:
      "Alles auf ihren Datenträgern wird gelöscht, und sie wird so neu aufgesetzt wie bei ihrer Einrichtung. Ihre Adresse bleibt.",
  },
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
