import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  title: "總覽",
  about: (company: string): string => `${company} 的產品與支援`,
  websites: "網站",
  websitesAndServices: "網站和服務",
  website: "網站",
  product: "產品",
  plan: "方案",
  space: "空間",
  certificate: "憑證",
  renewal: "續費",
  noWebsites: "沒有網站",
  noTickets: "沒有未解決的工單",
  endsOn: (day: string) => `${day} 終止`,
  offers: "產品",
  allOffers: "全部",
};
