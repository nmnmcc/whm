/** All that was found, of every kind, with what fits best first. */
import { Array, Number, Schema, String, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { isEnough, mostOfKind } from "#domain/Search";

import { queries } from "../../Client.ts";
import { amountOf, HitBadge, holderOf, kindNames, nounOfHit, shown } from "../../Hits.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListFound extends UiHttpApi.QueryService<ListFound>()("staff/ListFound", {
  ...queries,
  group: "overview",
  endpoint: "searchList",
}) {}

export const Search = Html.component({
  name: "Search",
  props: Schema.Struct({ route: StaffRoute.subset(["Search"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ListFound,
      args: ({ props: { route } }) => {
        const { q = "", ...part } = route.search;
        return isEnough(q) ? { query: { q, ...part } } : undefined;
      },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { before, kind, q = "" } = h.props.route.search;
      const own = texts.search;
      const [plurals, nouns, show] = [kindNames(texts), nounOfHit(texts), shown(words)];
      const at = (part: Omit<typeof h.props.route.search, "q">) => StaffRoute.Search.href({ search: { q, ...part } });
      // Beyond that nobody has counted.
      const counted = (count: number) =>
        count < mostOfKind ? format.number(count) : own.atLeast(format.number(count));
      return Page(h, {
        props: { title: texts.titles.Search },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(h, FilterText({ label: own.label, name: "q", value: q })),
            String.trim(q) === ""
              ? null
              : !isEnough(q)
                ? h.p(own.tooShort)
                : Loaded(h, words, h.queries.found, ({ counts, entries, next }) =>
                    h.div.class("stack").children(
                      Views(h, texts.overview.queue.kind, [
                        {
                          label: words.messages.common.all,
                          count: counted(Number.sumAll(Array.map(counts, Struct.get("count")))),
                          isCurrent: kind === undefined,
                          href: at({}),
                        },
                        ...Array.map(counts, ({ count, kind: each }) => ({
                          label: plurals[each],
                          count: counted(count),
                          isCurrent: each === kind,
                          href: at({ kind: each }),
                        })),
                      ]),
                      Table(h, words, {
                        rows: entries,
                        key: ({ hit }) => `${show(hit).href} ${show(hit).name}`,
                        empty: { add: null },
                        columns: [
                          {
                            name: texts.customers.fields.name,
                            cell: ({ hit }) => {
                              const { about, href, name } = show(hit);
                              return h.div(
                                h.a.attr("href", href).children(name),
                                about !== "" && h.div.class("faint small").children(about),
                              );
                            },
                          },
                          { name: texts.overview.queue.kind, cell: ({ hit }) => nouns[hit._tag] },
                          { name: texts.titles.Customer, cell: ({ hit }) => holderOf(hit) },
                          { name: texts.customers.list.status, cell: ({ hit }) => HitBadge(h, words, hit) },
                          { name: own.changed, cell: ({ changedAt }) => Day(h, words, format.dayOf(changedAt)) },
                          {
                            name: words.messages.document.amount,
                            isNumber: true,
                            cell: ({ hit }) => amountOf(h, { texts, words }, hit),
                          },
                        ],
                      }),
                      Pager(h, words, before, next ?? undefined, (more) =>
                        at({ ...(kind === undefined ? {} : { kind }), ...more }),
                      ),
                    ),
                  ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListFound.layer]));
