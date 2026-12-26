/** The kinds of what waits, each with how much there is of it, and what was done. */
import { Array, Number, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { FilterChoice, Part } from "#components/Filter";
import { Words } from "#components/Words";
import type { QueueKind } from "#domain/Vocabulary";
import { ListedKind } from "#domain/Workbench";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Texts } from "../../Texts.ts";
import { whoseOf } from "./Narrowing.ts";

type Search = Extract<StaffRoute, { readonly _tag: "Queue" }>["search"];

const Listing = StaffRoute.subset(["Queue", "Todos", "Done"]);

/** Customers write at any time, and so do colleagues. */
export const refetchInterval = "30 seconds";

/** How the page counts what it lists, again and again. */
class CountShown extends UiHttpApi.QueryService<CountShown>()("staff/CountShown", {
  ...queries,
  group: "planning",
  endpoint: "queueCounts",
  refetchInterval,
}) {}

/** What the address asks for, as the server is asked for it. */
export const askedOf = ({ assignee, ...search }: Omit<Search, "form" | "open" | "saving">) => ({
  ...search,
  ...whoseOf(assignee),
});

/** What is looked for stays the same from one kind to the next, as far as both know it. */
const sameIn = (route: typeof Listing.Type) =>
  route._tag === "Queue"
    ? Struct.pick(route.search, ["assignee", "due", "groupId", "search"])
    : route._tag === "Todos"
      ? Struct.pick(route.search, ["assignee", "due", "search"])
      : {};

/** Every kind is called like the page that has all of it. */
const names = ({ billing, overview, sales, titles }: StaffTexts): Readonly<Record<QueueKind, string>> => ({
  Ticket: titles.Tickets,
  Order: titles.Orders,
  Service: titles.Services,
  Cancellation: sales.transitions.views.cancellations,
  Invoice: titles.Invoices,
  Domain: titles.DomainFindings,
  Dispute: titles.Disputes,
  Payout: billing.payouts.list,
  Quote: titles.Quotes,
  Permission: overview.queue.permissions,
  Todo: titles.Todos,
  Failure: titles.Failure,
});

/** The kind of what waits, as a condition of a view. */
export const KindChoice = (texts: StaffTexts, value: ListedKind | undefined) =>
  FilterChoice({
    label: texts.overview.queue.kind,
    name: "kind",
    value,
    options: Array.map(ListedKind.literals, (kind) => ({ value: kind, label: names(texts)[kind] })),
  });

/** What should not be there at all has a place only as long as some of it is. */
const rare: ReadonlyArray<QueueKind> = ["Domain", "Dispute", "Payout", "Quote", "Permission", "Failure"];

export const Shelves = Html.component({
  name: "Shelves",
  props: Schema.Struct({
    route: Listing,
    /** What the queue can be asked, for a view of it. */
    parts: Schema.optionalKey(Schema.Array(Part)),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    counts: {
      query: CountShown,
      args: ({ props: { route } }) => ({ query: askedOf(sameIn(route)) }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { parts = [], route } = h.props;
      const counts = AsyncResult.value(h.queries.counts);
      const search = sameIn(route);
      const now = route._tag === "Queue" ? route.search.kind : route._tag === "Todos" ? "Todo" : undefined;
      const tabs = [
        {
          label: words.messages.common.all,
          count: Option.getOrUndefined(
            Option.map(counts, (all) => words.format.number(Number.sumAll(Array.map(all, Struct.get("entries"))))),
          ),
          isCurrent: route._tag === "Queue" && now === undefined,
          href: StaffRoute.Queue.href({ search }),
        },
        ...Array.flatMap(
          Option.getOrElse(counts, () => []),
          ({ count, kind }) =>
            count === 0 && kind !== now && Array.contains(rare, kind)
              ? []
              : [
                  {
                    label: names(texts)[kind],
                    count: words.format.number(count),
                    isCurrent: kind === now,
                    href:
                      kind === "Todo"
                        ? StaffRoute.Todos.href({
                            search: "groupId" in search ? Struct.omit(search, ["groupId"]) : search,
                          })
                        : StaffRoute.Queue.href({ search: { ...search, kind } }),
                  },
                ],
        ),
        { label: texts.titles.Done, isCurrent: route._tag === "Done", href: StaffRoute.Done.href() },
      ];
      return SavedViews(h, {
        props: {
          label: texts.titles.Queue,
          tabs,
          list: "Queue",
          asked:
            route._tag === "Queue"
              ? { _tag: "Queue", filter: askedOf(Struct.omit(route.search, ["before", "form", "open", "saving"])) }
              : null,
          parts,
          saving: route._tag === "Queue" ? route.search.saving : undefined,
        },
      });
    },
  })
  .pipe(Component.provide(CountShown.layer));
