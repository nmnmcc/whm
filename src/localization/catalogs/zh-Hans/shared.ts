/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { metering } from "./metering.ts";
import { activity, credit, invoice, objection, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  activity,
  common,
  credit,
  denial,
  document,
  entrance,
  invoice,
  machine: {
    title: "机器",
    reinstallQuestion: (name) => `重装 ${name}`,
    reinstallConsequence: "删除磁盘上的全部数据，保留地址",
  },
  metering,
  objection,
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
