/** What was found of every kind, with the ways to the lists that have all of it. */
import { Array, Schema, String } from "effect";
import { Html } from "effect/ui/html";

import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { isEnough } from "#domain/Search";

import { HitBadge, kindNames, listOf, shown } from "../../Hits.ts";
import { StaffRoute } from "../../routes.ts";
import { FindEverything } from "../../Search.ts";
import { Texts } from "../../Texts.ts";

export const Search = Html.component({
  name: "Search",
  props: Schema.Struct({ route: StaffRoute.subset(["Search"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: FindEverything,
      args: ({ props: { route } }) => {
        const { q = "" } = route.search;
        return isEnough(q) ? { query: { q } } : undefined;
      },
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { q = "" } = h.props.route.search;
    const own = texts.search;
    const names = kindNames(texts);
    const show = shown(words);
    return Page(h, {
      props: { title: texts.titles.Search },
      view: (page) =>
        h.section.class("stack").children(
          page.title(h.h1),
          Filter(h, FilterText({ label: own.label, name: "q", value: q })),
          String.trim(q) === ""
            ? h.p.class("faint").children(own.what)
            : !isEnough(q)
              ? h.p(own.tooShort)
              : Loaded(h, words, h.queries.found, (groups) =>
                  h.div.class("stack").children(
                    Array.isReadonlyArrayEmpty(groups) && h.p(own.nothing),
                    ...Array.map(groups, ({ entries, isLast, kind }) => {
                      const rows = Array.map(entries, (hit) => ({ hit, ...show(hit) }));
                      const list = isLast ? null : listOf(kind, q);
                      return h.section
                        .key(kind)
                        .class("stack")
                        .children(
                          h.h2(names[kind]),
                          Table(h, words, {
                            rows,
                            key: ({ about, href, name }) => `${href} ${name} ${about}`,
                            empty: { add: null },
                            columns: [
                              {
                                name: texts.customers.fields.name,
                                cell: ({ about, href, name }) =>
                                  h.div(
                                    h.a.attr("href", href).children(name),
                                    h.div.class("faint small").children(about),
                                  ),
                              },
                              { name: texts.customers.list.status, cell: ({ hit }) => HitBadge(h, words, hit) },
                            ],
                          }),
                          list !== null && h.p(h.a.attr("href", list).children(own.list)),
                        );
                    }),
                  ),
                ),
        ),
    });
  },
});
