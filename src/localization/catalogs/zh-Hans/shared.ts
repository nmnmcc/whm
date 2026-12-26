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
    title: "第三方服务",
    provider: "提供方",
    data: "数据",
    learnt: {
      visits: "Cookie 和访问的页面",
      orders: "已付款的订单，不含姓名",
      person: "姓名和电子邮箱",
    },
    allow: "允许",
    decline: "拒绝",
  },
  siteClosing: {
    title: "维护",
    start: "开始",
    end: "结束",
    planned: (when) => `维护：${when}`,
    from: (moment) => `维护将于 ${moment} 开始`,
  },
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "机器",
    reinstallQuestion: (name) => `重装 ${name}`,
    reinstallConsequence: "删除磁盘上的全部数据，保留地址",
    sshKey: "SSH 密钥",
  },
  metering,
  network: {
    availability: "90 天可用率",
    fine: "无故障",
    on: (state, days) => `${state}：${days}`,
  },
  objection,
  registry,
  rights: {
    role: "角色",
    permissions: "权限",
    scope: "范围",
    whole: "全部",
    until: "到期",
    untilDay: (day) => `${day} 到期`,
    needsSecondStep: "必须两步验证",
    twoStep: "两步验证",
    on: "开",
    off: "关",
    owner: "所有者",
    inArea: (area, permissions) => `${area}：${permissions}`,
  },
  rule,
  statement,
  suspension,
  vocabulary,
};
