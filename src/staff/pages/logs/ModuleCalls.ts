/** What panels, registrars and payment gateways were asked, and what they answered. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import * as EuropeanUnion from "#domain/EuropeanUnion";
import { authorities, gateways, panels, registrars } from "#domain/Modules";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListCalls extends UiHttpApi.QueryService<ListCalls>()("staff/ListModuleCalls", {
  ...queries,
  group: "logs",
  endpoint: "calls",
}) {}

const modules: ReadonlyArray<string> = [
  ...Struct.keys(panels),
  ...Struct.keys(registrars),
  ...Struct.keys(gateways),
  ...Struct.keys(authorities),
  EuropeanUnion.database,
];

export const ModuleCalls = Html.component({
  name: "ModuleCalls",
  props: Schema.Struct({ route: StaffRoute.subset(["ModuleCalls"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { calls: { query: ListCalls, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { calls: own } = texts.logs;
      const { common } = words.messages;
      const { before, ...filter } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.ModuleCalls },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Filter(
              h,
              words,
              StaffRoute.ModuleCalls.href(),
              FilterChoice(h, words, {
                label: own.module,
                name: "module",
                value: filter.module,
                options: Array.map(modules, (value) => ({ value, label: moduleName(value, texts.modules) })),
              }),
              FilterChoice(h, words, {
                label: own.result,
                name: "only",
                value: filter.only,
                options: [{ value: "failed", label: own.failed }],
              }),
            ),
            Loaded(h, words, h.queries.calls, (calls) =>
              h.div.class("stack").children(
                Array.isReadonlyArrayEmpty(calls.entries)
                  ? h.p.class("empty").children(common.nothing)
                  : h.ul
                      .class("unfold")
                      .children(
                        ...Array.map(calls.entries, ({ action, createdAt, failed, id, module, request, response }) =>
                          h.li
                            .key(id)
                            .children(
                              h.details(
                                h.summary(
                                  h.strong(action),
                                  h.span(moduleName(module, texts.modules)),
                                  h.span.class("faint").children(Moment(h, words, createdAt)),
                                  failed ? Badge(h, "bad", own.failed) : Badge(h, "good", own.succeeded),
                                ),
                                h.div
                                  .class("columns columns-l")
                                  .children(
                                    h.section(h.h2(own.request), h.pre(request)),
                                    h.section(h.h2(own.response), h.pre(response)),
                                  ),
                              ),
                            ),
                        ),
                      ),
                Pager(h, words, before, nextOf(calls), (more) =>
                  StaffRoute.ModuleCalls.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListCalls.layer));
