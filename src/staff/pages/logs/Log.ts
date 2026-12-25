/** All logs in one list: what was done, what other systems were asked, the mails of both ways, and what went wrong. */
import { Array, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterSpan, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Empty, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { type TimelineFilter, TimelineKind } from "#domain/Logs";
import { ActorKind } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListAdmins } from "../setup/Parts.ts";
import { ListTimeline, LogRows } from "./LogParts.ts";

/** What a page asks for that leads here, and what no field of the filter says. */
const partIn = (
  { about, occasion, program }: TimelineFilter,
  texts: { readonly ofRecord: string; readonly ofOccasion: string; readonly ofKey: string },
): string | undefined =>
  occasion !== undefined
    ? texts.ofOccasion
    : program !== undefined
      ? texts.ofKey
      : about !== undefined
        ? texts.ofRecord
        : undefined;

export const Log = Html.component({
  name: "Log",
  props: Schema.Struct({ route: StaffRoute.subset(["Log"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    entries: { query: ListTimeline, args: ({ props }) => ({ query: props.route.search }) },
    admins: {
      query: ListAdmins,
      args: ({ props, reads: { visit } }) =>
        props.route.search.kind === "Activity" && visit.sees("Admins") ? {} : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { logs: own, titles } = texts;
      const { vocabulary } = words.messages;
      const { before, ...filter } = h.props.route.search;
      const { kind } = filter;
      const part = partIn(filter, own.parts);
      // What only one of the logs knows is not asked of another.
      const everywhere = Struct.pick(filter, ["about", "from", "occasion", "search", "until"]);
      const view = (value: TimelineKind | undefined, label: string) => ({
        label,
        href: StaffRoute.Log.href({ search: value === undefined ? everywhere : { ...everywhere, kind: value } }),
        isCurrent: kind === value,
      });
      const isOf = (value: TimelineKind) => kind === undefined || kind === value;

      return Page(h, {
        props: { title: titles.Log },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            Views(h, titles.Log, [
              view(undefined, words.messages.common.all),
              ...pipe(
                TimelineKind.literals,
                // What came in is about tickets, or was to be.
                Array.filter((value) => value !== "Incoming" || visit.may("support")),
                Array.map((value) => view(value, own.views[value])),
              ),
            ]),
            part !== undefined && h.p(part, " ", h.a.attr("href", StaffRoute.Log.href()).children(own.parts.all)),
            Filter(
              h,
              FilterText({ label: words.messages.common.search, name: "search", value: filter.search }),
              isOf("Activity") &&
                FilterChoice({
                  label: own.by,
                  name: "actor",
                  value: filter.actor,
                  options: Array.map(ActorKind.literals, (value) => ({ value, label: vocabulary.actorKind[value] })),
                }),
              ...AsyncResult.match(h.queries.admins, {
                onInitial: () => [],
                onFailure: () => [],
                onSuccess: ({ value }) => [
                  FilterChoice({
                    label: vocabulary.actorKind.admin,
                    name: "adminId",
                    value: filter.adminId,
                    options: Array.map(value, ({ id, name }) => ({ value: id, label: name })),
                  }),
                ],
              }),
              isOf("Call") &&
                FilterChoice({
                  label: own.failures.system,
                  name: "module",
                  value: filter.module,
                  options: Array.map(Record.keys(words.naming.modules), (value) => ({
                    value,
                    label: moduleName(value, words.naming),
                  })),
                }),
              kind !== "Activity" &&
                FilterChoice({
                  label: own.calls.result,
                  name: "only",
                  value: filter.only,
                  options: [{ value: "failed", label: own.calls.failed }],
                }),
              FilterSpan({
                label: own.daily.plan.period,
                from: { name: "from", value: filter.from },
                until: { name: "until", value: filter.until },
              }),
            ),
            Loaded(h, words, h.queries.entries, (found) =>
              h.div.class("stack").children(
                Array.isReadonlyArrayNonEmpty(found.entries)
                  ? LogRows(h, h.reads, found.entries)
                  : Empty(h, {
                      // With filters that says little of the log itself.
                      text:
                        Struct.keys(Struct.omit(filter, ["kind"])).length > 0
                          ? words.messages.common.notFound
                          : words.messages.common.nothing,
                    }),
                Pager(h, words, before, nextOf(found), (more) =>
                  StaffRoute.Log.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTimeline.layer, ListAdmins.layer]));
