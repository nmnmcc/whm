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
    title: "Máquina",
    reinstallQuestion: (name) => `Reinstalar ${name}?`,
    reinstallConsequence:
      "Tudo o que há nos discos dela é apagado, e ela é configurada de novo como quando foi criada. O endereço continua o mesmo.",
  },
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
