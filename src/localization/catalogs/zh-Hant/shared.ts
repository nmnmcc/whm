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
    title: "第三方服務",
    provider: "提供者",
    data: "資料",
    learnt: {
      visits: "Cookie 和造訪的頁面",
      orders: "已付款的訂單，不含姓名",
      person: "姓名和電子郵件地址",
    },
    allow: "允許",
    decline: "拒絕",
  },
  siteClosing: {
    title: "維護",
    start: "開始",
    end: "結束",
    planned: (when) => `維護：${when}`,
    from: (moment) => `維護將於 ${moment} 開始`,
  },
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "機器",
    reinstallQuestion: (name) => `重新安裝 ${name}`,
    reinstallConsequence: "刪除磁碟上的全部資料，保留位址",
    sshKey: "SSH 金鑰",
  },
  metering,
  network: {
    availability: "90 天可用率",
    fine: "無故障",
    on: (state, days) => `${state}：${days}`,
  },
  objection,
  registry,
  rights: {
    role: "角色",
    permissions: "權限",
    scope: "範圍",
    whole: "全部",
    until: "到期",
    untilDay: (day) => `${day} 到期`,
    needsSecondStep: "必須兩步驟驗證",
    twoStep: "兩步驟驗證",
    on: "開",
    off: "關",
    owner: "擁有者",
    inArea: (area, permissions) => `${area}：${permissions}`,
  },
  rule,
  statement,
  suspension,
  vocabulary,
};
