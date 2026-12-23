/** What stands beside the form with which people sign in: whose pages these are, larger than anything else. */
import { Array, String } from "effect";
import type { Html } from "effect/ui/html";

import { name, Sign } from "./Sign.ts";

/** Staff see the sign of wsctl, as they work with it. */
export const StaffEntrance = <M>(h: Html.H<M>) =>
  h.header.class("entrance-side entrance-staff").children(h.p(name), Sign(h));

/** How many letters a word may have to stand in the largest type without a break. */
const most = 8;

/** Customers see the company, and nothing of wsctl. */
export const CustomerEntrance = <M>(
  h: Html.H<M>,
  { company, href }: { readonly company: string; readonly href: string },
) =>
  h.header
    .class(
      "entrance-side entrance-customer",
      Array.some(String.split(company, " "), (word) => word.length > most) && "entrance-long",
    )
    .children(h.a.attr("href", href).children(company));
