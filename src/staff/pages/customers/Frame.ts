/** What the pages about one customer have in common: who it is, in which state, and the ways between the pages. */
import { Array, Struct } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Views, Within } from "#components/Views";
import type { Wording } from "#components/Words";
import type { CustomerView } from "#domain/Accounts";
import type { CustomerId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Marks, Ways } from "./Marks.ts";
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

/** What there is to see of a customer. A view of several pages names them below itself. */
const views = {
  overview: ["Customer"],
  holdings: ["CustomerHoldings"],
  billing: ["CustomerCredit", "CustomerPayMethods", "CustomerStatement", "CustomerTaxId"],
  records: ["CustomerNotes", "CustomerMails", "CustomerFiles"],
  profile: ["CustomerProfile", "CustomerContacts", "CustomerData"],
} as const;
type Tab = (typeof views)[keyof typeof views][number];

const addressOf = (tag: Tab, id: CustomerId): string => StaffRoute[tag].href({ params: { id } });

/** A page about a customer. Its heading is the customer, and only the title of the window says which page it is. */
export const CustomerPage = <M, C extends View.Content<M, any>, Actions extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  customer: AsyncResult.AsyncResult<Customer, Failure>,
  current: Tab,
  view: (customer: Customer) => C,
  /** What can be done for the customer, on the page where that is looked for. */
  actionsFor?: (customer: Customer) => Actions,
) => {
  const { titles } = texts;
  const seen = Array.flatMap(Struct.keys(views), (name) => {
    const pages: ReadonlyArray<Tab> = views[name];
    const [first, ...others] = Array.filter(pages, visit.sees);
    return first === undefined ? [] : [{ name, first, pages: [first, ...others] }];
  });
  const beside = Array.flatMap(seen, ({ pages }) => (Array.contains(pages, current) ? pages : []));
  return LoadedPage(h, words, customer, (found) =>
    Page(h, {
      props: { title: current === "Customer" ? found.name : `${titles[current]} · ${found.name}` },
      view: () =>
        h.section.class("stack-l stack").children(
          Head(h, {
            title: h.h1(found.name),
            state: h.div
              .class("row")
              .children(Marks(h, { texts, words }, found), found.group !== null && GroupTag(h, found.group)),
            about: Ways(h, words, found),
            ...(actionsFor === undefined ? {} : { actions: [actionsFor(found)] }),
          }),
          h.div.class("stack").children(
            Views(
              h,
              titles.Customer,
              Array.map(seen, ({ first, name, pages }) => ({
                label: texts.customers.views[name],
                href: addressOf(first, found.id),
                isCurrent: Array.contains(pages, current),
              })),
            ),
            beside.length > 1 &&
              Within(
                h,
                titles[current],
                Array.map(beside, (tag) => ({
                  label: titles[tag],
                  href: addressOf(tag, found.id),
                  isCurrent: tag === current,
                })),
              ),
          ),
          // The page of the notes has them all.
          current !== "CustomerNotes" && StickyNotes(h, { props: { customerId: found.id } }),
          view(found),
        ),
    }),
  );
};
