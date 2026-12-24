/** Where a saved view is found: the address of its list, narrowed down as the view has it. */
import { Array, Struct } from "effect";

import type { SavedViewId } from "#domain/Ids";
import { ViewConditions } from "#domain/SavedViews";
import type { TicketFilter } from "#domain/Support";
import type { TransitionFilter } from "#domain/Transitions";
import type { WhoseWork } from "#domain/Workbench";

import { StaffRoute } from "./routes.ts";

/** Whose work an address asks for. Without a word of it, it is what the one who looks has, and what nobody has. */
const whoseIn = (assignee: WhoseWork | undefined) =>
  assignee === undefined ? { assignee: "all" as const } : assignee === "mine" ? {} : { assignee };

/** The address of a list that is asked this, with the form in front of it that keeps it under a name if that is wanted. */
export const addressOf = (conditions: ViewConditions, form: { readonly saving?: "new" | SavedViewId } = {}): string =>
  ViewConditions.match(conditions, {
    Queue: ({ filter: { assignee, ...filter } }) =>
      StaffRoute.Queue.href({ search: { ...filter, ...whoseIn(assignee), ...form } }),
    Customers: ({ filter }) => StaffRoute.Customers.href({ search: { ...filter, ...form } }),
    Orders: ({ filter }) => StaffRoute.Orders.href({ search: { ...filter, ...form } }),
    Services: ({ filter }) => StaffRoute.Services.href({ search: { ...filter, ...form } }),
    Changes: ({ filter }) => StaffRoute.Changes.href({ search: { ...filter, ...form } }),
    Invoices: ({ filter }) => StaffRoute.Invoices.href({ search: { ...filter, ...form } }),
    Tickets: ({ filter }) => StaffRoute.Tickets.href({ search: { status: "any", ...filter, ...form } }),
  });

type Shown<Page extends StaffRoute["_tag"]> = Extract<StaffRoute, { readonly _tag: Page }>["search"];

/** What the list of tickets is asked. Whoever looks for something, or for the tickets of a customer, also wants the closed ones. */
export const ticketsAsked = ({ status, ...shown }: Shown<"Tickets">): TicketFilter => {
  const search = Struct.omit(shown, ["saving"]);
  if (status === "any") return search;
  if (status !== undefined) return { ...search, status };
  const isSought = search.search !== undefined || search.customerId !== undefined || search.conditions !== undefined;
  return isSought ? search : { ...search, status: "pending" };
};

/** What the list of changes and cancellations is asked. Without anything it has what is still to come. */
export const changesAsked = (shown: Shown<"Changes">): TransitionFilter => {
  const asked = Struct.omit(shown, ["open", "saving"]);
  return Array.isReadonlyArrayEmpty(Struct.keys(Struct.omit(asked, ["before"]))) ? { ...asked, state: "open" } : asked;
};
