/** The kinds of what waits, each with how much there is of it, and what was done. */
import { Array, Number, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { QueueKind } from "#domain/Vocabulary";
import type { QueueFilter } from "#domain/Workbench";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

type Search = Extract<StaffRoute, { readonly _tag: "Queue" }>["search"];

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
export const askedOf = ({ assignee, ...search }: Omit<Search, "form">): QueueFilter =>
  assignee === "all" ? search : { ...search, assignee: assignee ?? "mine" };

/** Every kind is called like the page that has all of it. */
const names = ({ titles }: StaffTexts): Readonly<Record<QueueKind, string>> => ({
  Ticket: titles.Tickets,
  Order: titles.Orders,
  Service: titles.Services,
  Cancellation: titles.CancelRequests,
  Invoice: titles.Invoices,
  Domain: titles.DomainFindings,
  Dispute: titles.Disputes,
  Todo: titles.Todos,
  Failure: titles.Failures,
});

/** What should not be there at all has a place only as long as some of it is. */
const rare: ReadonlyArray<QueueKind> = ["Domain", "Dispute", "Failure"];

export const Shelves = Html.component({
  name: "Shelves",
  props: Schema.Struct({ route: StaffRoute.subset(["Queue", "Done"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    counts: {
      query: CountShown,
      args: ({ props: { route } }) => ({
        query: askedOf(route._tag === "Queue" ? Struct.omit(route.search, ["before", "form", "kind", "order"]) : {}),
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { route } = h.props;
      const counts = AsyncResult.value(h.queries.counts);
      const search = route._tag === "Queue" ? Struct.omit(route.search, ["before", "form", "kind"]) : {};
      const now = route._tag === "Queue" ? route.search.kind : undefined;
      return Views(h, texts.titles.Queue, [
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
                    href: StaffRoute.Queue.href({ search: { ...search, kind } }),
                  },
                ],
        ),
        { label: texts.titles.Done, isCurrent: route._tag === "Done", href: StaffRoute.Done.href() },
      ]);
    },
  })
  .pipe(Component.provide(CountShown.layer));
