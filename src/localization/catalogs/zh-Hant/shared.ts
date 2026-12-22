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
    title: "機器",
    reinstallQuestion: (name) => `要重新安裝 ${name} 嗎？`,
    reinstallConsequence: "其磁碟上的所有內容都會被刪除，並依建立時的樣子重新安裝。位址維持不變。",
  },
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
