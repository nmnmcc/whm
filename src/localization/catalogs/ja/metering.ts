import type { MeteringWords } from "../en/metering.ts";

export const metering: MeteringWords = {
  title: "従量課金",
  measured: "測定項目",
  used: "使用量",
  included: "無料分",
  includedMonthly: "月間の無料分",
  perUnit: "1 GB あたりの価格",
  beyond: (price: string, quantity: string) => `${quantity} 超：${price}`,
  cost: "費用",
  untilNow: "今月（現時点）",
  period: "期間",
  past: "過去の使用量",
  limit: "使用料金の月間上限",
  limitHint: "加算される税は含みません",
  noLimit: "上限なし",
  tellsAt: (amount: string) => `${amount} に達したらメール`,
  stopsAt: (amount: string) => `${amount} に達したら停止`,
  stops: "上限に達したら停止",
  setLimit: "上限を設定",
  schemes: { graduated: "段階ごとの単価", reached: "到達した段階の単価を全量に適用" },
};
