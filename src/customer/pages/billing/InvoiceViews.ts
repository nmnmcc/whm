/** What there is to read about the money of the account: its invoices, what corrected them, and the statement. */
import type { Html } from "effect/ui/html";

import { Views } from "#components/Views";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";

export const InvoiceViews = <M>(
  h: Html.H<M>,
  { billing, titles }: Pick<CustomerTexts, "billing" | "titles">,
  current: "Corrections" | "Invoices" | "Statement",
) =>
  Views(h, billing.invoices.step, [
    { label: titles.Invoices, href: CustomerRoute.Invoices.href(), isCurrent: current === "Invoices" },
    { label: titles.Corrections, href: CustomerRoute.Corrections.href(), isCurrent: current === "Corrections" },
    { label: titles.Statement, href: CustomerRoute.Statement.href(), isCurrent: current === "Statement" },
  ]);
