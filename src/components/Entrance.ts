/** What stands beside the form with which people sign in: whose pages these are, larger than anything else. */
import type { Html } from "effect/ui/html";

import { name, Sign } from "./Sign.ts";

/** Staff see the sign of wsctl, as they work with it. */
export const StaffEntrance = <M>(h: Html.H<M>) =>
  h.div.class("entrance-side entrance-staff").children(h.p(name), Sign(h));

/** Customers see the company, and nothing of wsctl. */
export const CustomerEntrance = <M>(
  h: Html.H<M>,
  { company, href }: { readonly company: string; readonly href: string },
) => h.div.class("entrance-side entrance-customer").children(h.a.attr("href", href).children(company));
