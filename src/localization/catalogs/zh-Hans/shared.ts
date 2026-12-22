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
    title: "机器",
    reinstallQuestion: (name) => `要重装 ${name} 吗？`,
    reinstallConsequence: "其磁盘上的所有内容都会被删除，并按创建时的样子重新安装。地址保持不变。",
  },
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
