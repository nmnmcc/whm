import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  title: "概要",
  about: (company: string): string => `${company} の商品とサポート`,
  websites: "ウェブサイト",
  websitesAndServices: "ウェブサイトとサービス",
  website: "ウェブサイト",
  product: "商品",
  plan: "プラン",
  space: "ディスク容量",
  certificate: "証明書",
  renewal: "更新",
  noWebsites: "ウェブサイトはありません",
  noTickets: "対応中のお問い合わせはありません",
  endsOn: (day: string) => `${day}に終了`,
  offers: "商品",
  allOffers: "すべて",
};
