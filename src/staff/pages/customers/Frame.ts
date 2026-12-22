/** What the pages about one customer have in common: who it is, in which state, and the ways between the pages. */
import { Array } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import type { Failure } from "#components/Failure";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import type { Wording } from "#components/Words";
import type { CustomerView } from "#domain/Accounts";
import type { CustomerId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Marks } from "./Marks.ts";
import { StickyNotes } from "./StickyNotes.ts";

export class GetCustomer extends UiHttpApi.QueryService<GetCustomer>()("staff/GetCustomer", {
  ...queries,
  group: "customers",
  endpoint: "get",
}) {}

export type Customer = typeof CustomerView.Type;

/** What the pages read of what is shared. */
export interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: { readonly sees: (tag: StaffRoute["_tag"]) => boolean };
}

type Tab =
  | "Customer"
  | "CustomerProfile"
  | "CustomerContacts"
  | "CustomerHoldings"
  | "CustomerCredit"
  | "CustomerPayMethods"
  | "CustomerStatement"
  | "CustomerData"
  | "CustomerTaxId"
  | "CustomerMails"
  | "CustomerNotes"
  | "CustomerFiles";

const tab = (tag: Tab, label: string, href: string) => ({ tag, label, href });

const tabsOf = (id: CustomerId, { customers, titles }: StaffTexts) => {
  const params = { id };
  return [
    tab("Customer", titles.Overview, StaffRoute.Customer.href({ params })),
    tab("CustomerProfile", customers.tabs.profile, StaffRoute.CustomerProfile.href({ params })),
    tab("CustomerNotes", titles.CustomerNotes, StaffRoute.CustomerNotes.href({ params })),
    tab("CustomerFiles", titles.CustomerFiles, StaffRoute.CustomerFiles.href({ params })),
    tab("CustomerContacts", titles.CustomerContacts, StaffRoute.CustomerContacts.href({ params })),
    tab("CustomerHoldings", titles.CustomerHoldings, StaffRoute.CustomerHoldings.href({ params })),
    tab("CustomerCredit", titles.CustomerCredit, StaffRoute.CustomerCredit.href({ params })),
    tab("CustomerPayMethods", titles.CustomerPayMethods, StaffRoute.CustomerPayMethods.href({ params })),
    tab("CustomerStatement", titles.CustomerStatement, StaffRoute.CustomerStatement.href({ params })),
    tab("CustomerTaxId", titles.CustomerTaxId, StaffRoute.CustomerTaxId.href({ params })),
    tab("CustomerMails", titles.CustomerMails, StaffRoute.CustomerMails.href({ params })),
    tab("CustomerData", titles.CustomerData, StaffRoute.CustomerData.href({ params })),
  ];
};

/** A page about a customer. Its heading is the customer, and only the title of the window says which page it is. */
export const CustomerPage = <M, C extends View.Content<M, any>, Actions extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  customer: AsyncResult.AsyncResult<Customer, Failure>,
  current: Tab,
  view: (customer: Customer) => C,
  /** What can be done for the customer, on the page where that is looked for. */
  actionsFor?: (customer: Customer) => Actions,
) =>
  LoadedPage(h, words, customer, (found) =>
    Page(h, {
      props: { title: current === "Customer" ? found.name : `${texts.titles[current]} · ${found.name}` },
      view: () =>
        h.section.class("stack-l stack").children(
          h.div.class("stack").children(
            Head(h, {
              title: h.h1(found.name),
              state: h.div
                .class("row")
                .children(Marks(h, { texts, words }, found), found.group !== null && GroupTag(h, found.group)),
              about: h.div
                .class("row")
                .children(
                  Copyable(h, { props: { text: found.email, href: `mailto:${found.email}` } }),
                  found.phone !== null &&
                    h.a.class("whole").attr("href", `tel:${found.phone}`).children(words.format.phone(found.phone)),
                ),
              ...(actionsFor === undefined ? {} : { actions: [actionsFor(found)] }),
            }),
            h.nav
              .class("tabs")
              .attr("aria-label", texts.titles.Customer)
              .children(
                ...Array.map(
                  Array.filter(tabsOf(found.id, texts), ({ tag }) => visit.sees(tag)),
                  ({ href, label, tag }) =>
                    h.a
                      .key(tag)
                      .attrs({ href, "aria-current": tag === current ? "page" : undefined })
                      .children(label),
                ),
              ),
          ),
          // The page of the notes has them all.
          current !== "CustomerNotes" && StickyNotes(h, { props: { customerId: found.id } }),
          view(found),
        ),
    }),
  );
