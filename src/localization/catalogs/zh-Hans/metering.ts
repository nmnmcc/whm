import type { MeteringWords } from "../en/metering.ts";

export const metering: MeteringWords = {
  title: "按用量计费",
  measured: "计量项目",
  used: "已用",
  included: "包含",
  includedMonthly: "每月包含",
  perUnit: "每 GB 价格",
  beyond: (price: string, quantity: string) => `超过 ${quantity}：${price}`,
  cost: "费用",
  untilNow: "本月至今",
  period: "期间",
  past: "以往用量",
  limit: "每月上限",
  limitHint: "不含另加的税",
  noLimit: "无上限",
  tellsAt: (amount: string) => `${amount}，达到后发邮件`,
  stopsAt: (amount: string) => `${amount}，达到后暂停`,
  stops: "达到上限时暂停",
  setLimit: "设置上限",
  schemes: { graduated: "各阶梯分别按其单价计费", reached: "全部用量按达到的阶梯单价计费" },
};
