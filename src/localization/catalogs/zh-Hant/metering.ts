import type { MeteringWords } from "../en/metering.ts";

export const metering: MeteringWords = {
  title: "依用量計費",
  measured: "計量項目",
  used: "已用",
  included: "包含",
  includedMonthly: "每月包含",
  perUnit: "每 GB 價格",
  beyond: (price: string, quantity: string) => `超過 ${quantity}：${price}`,
  cost: "費用",
  untilNow: "本月至今",
  period: "期間",
  past: "以往用量",
  limit: "每月上限",
  limitHint: "不含另加的稅",
  noLimit: "無上限",
  tellsAt: (amount: string) => `${amount}，達到後寄送郵件`,
  stopsAt: (amount: string) => `${amount}，達到後暫停`,
  stops: "達到上限時暫停",
  setLimit: "設定上限",
  schemes: { graduated: "各階梯分別依其單價計費", reached: "全部用量依達到的階梯單價計費" },
};
