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
    title: "マシン",
    reinstallQuestion: (name) => `${name} を再インストールしますか？`,
    reinstallConsequence:
      "ディスク上のデータはすべて削除され、作成時と同じ状態で設定し直されます。アドレスは変わりません。",
  },
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
