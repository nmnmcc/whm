import type { CustomerTexts } from "../../en/customer/index.ts";

export const home: CustomerTexts["home"] = {
  title: "概览",
  about: (company: string): string => `${company} 的产品与支持`,
  websites: "网站",
  websitesAndServices: "网站和服务",
  website: "网站",
  product: "产品",
  plan: "方案",
  space: "空间",
  certificate: "证书",
  renewal: "续费",
  noWebsites: "没有网站",
  noTickets: "没有未解决的工单",
  endsOn: (day: string) => `${day} 终止`,
  offers: "产品",
  allOffers: "全部",
};
