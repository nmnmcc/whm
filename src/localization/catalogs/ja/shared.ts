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
  others: {
    title: "外部サービス",
    provider: "提供元",
    data: "データ",
    learnt: {
      visits: "Cookie と閲覧ページ",
      orders: "支払い済みの注文（氏名なし）",
      person: "氏名とメールアドレス",
    },
    allow: "許可する",
    decline: "拒否する",
  },
  siteClosing: {
    title: "メンテナンス",
    start: "開始",
    end: "終了",
    planned: (when) => `メンテナンス: ${when}`,
    from: (moment) => `${moment} からメンテナンス`,
  },
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "マシン",
    reinstallQuestion: (name) => `${name} を再インストール`,
    reinstallConsequence: "ディスク上のデータをすべて削除。アドレスは維持",
    sshKey: "SSH 鍵",
  },
  metering,
  network: {
    availability: "90 日間の稼働率",
    fine: "障害なし",
    on: (state, days) => `${state}：${days}`,
  },
  objection,
  registry,
  rights: {
    role: "役割",
    permissions: "権限",
    scope: "範囲",
    whole: "すべて",
    until: "アクセス期限",
    untilDay: (day) => `${day} まで`,
    needsSecondStep: "2 段階認証を必須にする",
    twoStep: "2 段階認証",
    on: "オン",
    off: "オフ",
    owner: "所有者",
    inArea: (area, permissions) => `${area}：${permissions}`,
  },
  rule,
  statement,
  suspension,
  vocabulary,
};
