import type { CustomerTexts } from "../../en/customer/index.ts";
import { account } from "./account.ts";
import { billing } from "./billing.ts";
import { content } from "./content.ts";
import { domains } from "./domains.ts";
import { entrance } from "./entrance.ts";
import { frame } from "./frame.ts";
import { home } from "./home.ts";
import { orders } from "./orders.ts";
import { products } from "./products.ts";
import { progress } from "./progress.ts";
import { projects } from "./projects.ts";
import { renewals } from "./renewals.ts";
import { services } from "./services.ts";
import { store } from "./store.ts";
import { support } from "./support.ts";
import { titles } from "./titles.ts";

export { shared } from "../shared.ts";

export const texts: CustomerTexts = {
  frame,
  account,
  billing,
  content,
  domains,
  entrance,
  home,
  orders,
  products,
  progress,
  projects,
  renewals,
  services,
  store,
  support,
  titles,
};
