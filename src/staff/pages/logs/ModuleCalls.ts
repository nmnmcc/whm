/** What panels, registrars and payment gateways were asked, and what they answered. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Record, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Badge, Facts, Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import * as EuropeanUnion from "#domain/EuropeanUnion";
import type { ModuleLogEntry } from "#domain/Logs";
import type { ModuleKind, NamedModules } from "#domain/Modules";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { opening, Panes } from "../../Panes.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Days, EntryLine, Message, NoEntries } from "./Log.ts";

class ListCalls extends UiHttpApi.QueryService<ListCalls>()("staff/ListModuleCalls", {
  ...queries,
  group: "logs",
  endpoint: "calls",
}) {}

interface Place {
  readonly tag: "AccessPoints" | "Authorities" | "Gateways" | "Registrars" | "Servers" | "TaxRules";
  readonly href: string;
}

/** The page on which a module of each kind is set up. */
const placeOf: { readonly [Kind in ModuleKind]: (edit: string) => Place } = {
  gateway: (edit) => ({ tag: "Gateways", href: StaffRoute.Gateways.href({ search: { edit } }) }),
  authority: (edit) => ({ tag: "Authorities", href: StaffRoute.Authorities.href({ search: { edit } }) }),
  registrar: (edit) => ({ tag: "Registrars", href: StaffRoute.Registrars.href({ search: { edit } }) }),
  accessPoint: (edit) => ({ tag: "AccessPoints", href: StaffRoute.AccessPoints.href({ search: { edit } }) }),
  panel: () => ({ tag: "Servers", href: StaffRoute.Servers.href() }),
};

/** Every system that wsctl asks, with the page on which it is set up. */
const placesOf = (named: NamedModules): Readonly<Record<string, Place>> => ({
  ...Record.map(named, ({ kind }, name) => placeOf[kind](name)),
  [EuropeanUnion.database]: { tag: "TaxRules", href: StaffRoute.TaxRules.href() },
});

export const ModuleCalls = Html.component({
  name: "ModuleCalls",
  props: Schema.Struct({ route: StaffRoute.subset(["ModuleCalls"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    calls: { query: ListCalls, args: ({ props }) => ({ query: Struct.omit(props.route.search, ["open"]) }) },
  },
})
  .make({
    init: () => null,
    update: { Opened: ($, { id }) => $.run(opening(id)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { calls: own } = texts.logs;
      const { before, open, ...filter } = h.props.route.search;
      const modules = placesOf(words.naming.modules);
      const list = { ...filter, ...(before === undefined ? {} : { before }) };
      const stateOf = ({ failed }: ModuleLogEntry) =>
        failed ? Badge(h, "bad", own.failed) : Badge(h, "good", own.succeeded);

      const Entry = (call: ModuleLogEntry) => {
        const { action, createdAt, failed, module, request, response } = call;
        const place = Option.filter(Record.get(modules, module), ({ tag }) => visit.sees(tag));
        return h.article.class("stack").children(
          h.h2(action),
          Facts(h, [
            [own.module, moduleName(module, words.naming)],
            [texts.logs.when, Moment(h, words, createdAt)],
            [own.result, stateOf(call)],
          ]),
          failed && h.p(own.advice),
          failed &&
            Option.match(place, {
              onNone: () => null,
              onSome: ({ href, tag }) => h.div(LinkButton(h, { label: texts.titles[tag], color: "tonal", href })),
            }),
          h.h3(own.response),
          h.pre.class("card").children(response),
          h.h3(own.request),
          h.pre.class("card").children(request),
        );
      };

      return Page(h, {
        props: { title: texts.titles.ModuleCalls },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: own.intro }),
            Loaded(h, words, h.queries.calls, (calls) =>
              Panes(h, {
                list: (isWide) =>
                  h.div.class("stack").children(
                    Filter(
                      h,
                      FilterText({ label: own.search, name: "search", value: filter.search }),
                      FilterChoice({
                        label: own.module,
                        name: "module",
                        value: filter.module,
                        options: Array.map(Struct.keys(modules), (value) => ({
                          value,
                          label: moduleName(value, words.naming),
                        })),
                      }),
                      FilterChoice({
                        label: own.result,
                        name: "only",
                        value: filter.only,
                        options: [{ value: "failed", label: own.failed }],
                      }),
                    ),
                    Array.isReadonlyArrayNonEmpty(calls.entries)
                      ? Days(h, h.reads, calls.entries, ({ action, createdAt, failed, id, module }) =>
                          EntryLine(h, words, {
                            id,
                            href: StaffRoute.ModuleCalls.href({ search: { ...list, open: id } }),
                            isOpen: id === open,
                            isWide,
                            isBad: failed,
                            title: action,
                            about: [moduleName(module, words.naming), failed ? own.failed : ""],
                            createdAt,
                            icon: failed ? "error" : "check_circle",
                          }),
                        )
                      : NoEntries(h, words, filter, "swap_calls"),
                    Pager(h, words, before, nextOf(calls), (more) =>
                      StaffRoute.ModuleCalls.href({ search: { ...filter, ...more } }),
                    ),
                  ),
                entry: Option.match(
                  Array.findFirst(calls.entries, ({ id }) => id === open),
                  { onNone: () => null, onSome: Entry },
                ),
                back: { label: texts.logs.toList, href: StaffRoute.ModuleCalls.href({ search: list }) },
                none: own.none,
                icon: "swap_calls",
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCalls.layer, PatchAddress.layer]));
