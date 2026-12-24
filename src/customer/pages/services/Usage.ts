/** What a service uses: how much it is now, and how much it was in each of the last months. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Columns } from "#components/Chart";
import { Segments } from "#components/Control";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { OwnServiceView, type UsageMonth } from "#domain/Services";
import { addressIn } from "#domain/Site";
import { Metric } from "#domain/Vocabulary";

import { addresses, commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Tabs, titleOf } from "./Frame.ts";
import { Metering } from "./Metering.ts";
import { GetUsage } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";
import { sizeOf } from "./Used.ts";

class ReadUsage extends UiHttpApi.CommandService<ReadUsage>()("customer/ReadUsage", {
  ...commands,
  group: "services",
  endpoint: "readUsage",
}) {}
const RefreshButton = Action.make("RefreshButton", ServiceId, {
  command: ReadUsage,
  args: (id) => ({ params: { id } }),
});

const usedIn = { disk: "diskMegabytes", traffic: "trafficMegabytes" } as const;

/** The months of which something is known. */
const known = (months: ReadonlyArray<UsageMonth>, metric: Metric) =>
  Array.flatMap(months, (month) => {
    const used = month[usedIn[metric]];
    return used === null ? [] : [{ from: month.from, used }];
  });

const Message = UiSchema.TaggedEnum({ Chose: { metric: Metric } });

export const UsagePage = Html.component({
  name: "UsagePage",
  props: Schema.Struct({
    service: OwnServiceView,
    /** Whether the form with what its use may cost is open. */
    isLimiting: Schema.Boolean,
  }),
  model: Schema.Struct({ metric: Metric }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { usage: { query: GetUsage, args: ({ props: { service } }) => ({ params: { id: service.id } }) } },
})
  .make({
    init: () => ({ metric: "disk" }),
    update: { Chose: ($, { metric }) => $.set({ metric }) },
    view: (h, { metric }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { parts, title, usage: own } = texts.services;
      const { isLimiting, service } = h.props;
      const rights = rightsOf(visit, service);
      const names = { disk: own.space, traffic: own.traffic };
      const last = Option.getOrNull(AsyncResult.value(h.queries.usage))?.last ?? null;

      const tile = (label: string, used: number | null, limit: number | null) =>
        used !== null &&
        h.li
          .key(label)
          .class("tile")
          .children(
            h.span.class("faint").children(label),
            h.div.class("figure").children(sizeOf(words, used)),
            h.span.class("faint small").children(limit === null ? own.unlimited : own.upTo(sizeOf(words, limit))),
          );

      return Page(h, {
        props: { title: parts.usage, headTitle: title(parts.usage, titleOf(words, service)), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: last !== null && own.readAt(format.instant(last.readAt)),
              actions: [
                service.abilities.usage &&
                  rights.may("services.change") &&
                  RefreshButton(h, { props: { subject: service.id, label: own.refresh, success: own.refreshed } }),
                last !== null &&
                  LinkButton(h, {
                    label: "CSV",
                    icon: "download",
                    href: addressIn(visit.site, addresses.services.usageFile({ params: { id: service.id } })),
                  }).attrs({ rel: "external", download: "" }),
              ],
            }),
            service.isWebsite && Tabs(h, words, texts, rights, service, "usage"),
            Loaded(h, words, h.queries.usage, ({ last: now, months }) => {
              if (now === null) return h.p.class("faint").children(own.unknown);
              const there = Array.filter(Metric.literals, (each) => Array.isReadonlyArrayNonEmpty(known(months, each)));
              const shown = Array.contains(there, metric) ? metric : Option.getOrNull(Array.head(there));
              const newest = Option.getOrNull(Array.last(months))?.from ?? null;
              return h.div.class("stack stack-l").children(
                h.ul
                  .class("tiles")
                  .children(
                    tile(own.space, now.diskMegabytes, now.diskLimit),
                    tile(own.traffic, now.trafficMegabytes, now.trafficLimit),
                  ),
                shown !== null &&
                  Part(
                    h,
                    {
                      title: names[shown],
                      more:
                        there.length > 1 &&
                        Segments(h, {
                          label: parts.usage,
                          name: h.id("metric"),
                          options: Array.map(there, (value) => ({ value, label: names[value] })),
                          value: shown,
                          onPick: (picked) => Message.Chose({ metric: picked }),
                        }),
                    },
                    Columns(
                      h,
                      shown === "disk" ? own.atMonthsEnd : own.inEachMonth,
                      Array.map(known(months, shown), ({ from, used }) => ({
                        label: format.monthInShort(from),
                        value: used,
                        written: sizeOf(words, used),
                        isHot: from === newest,
                      })),
                    ),
                  ),
              );
            }),
            Metering(h, { props: { service, isLimiting } }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetUsage.layer, ReadUsage.layer]));
