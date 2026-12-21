/** What a service uses of its server. The panel tells it, which may take a while or fail. */
import { Array, Option, Order, pipe, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";

import { outside, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class GetUsageDays extends UiHttpApi.QueryService<GetUsageDays>()("staff/GetUsageDays", {
  ...queries,
  group: "staffServices",
  endpoint: "usageDays",
}) {}
class GetUsage extends UiHttpApi.QueryService<GetUsage>()("staff/GetUsage", {
  ...outside,
  group: "staffServices",
  endpoint: "usage",
  staleTime: "5 minutes",
}) {}

export const Usage = Html.component({
  name: "Usage",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    usage: { query: GetUsage, args: ({ props: { id } }) => ({ params: { id } }) },
    days: { query: GetUsageDays, args: ({ props: { id } }) => ({ params: { id } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.sales.service;
      const size = (megabytes: number) => words.format.fileSize(megabytes * 2 ** 20);
      const used = (megabytes: number | null, limit: number | null) =>
        megabytes === null
          ? null
          : limit === null
            ? own.unlimited(size(megabytes))
            : own.ofLimit(size(megabytes), size(limit));
      const most = (sizes: ReadonlyArray<number | null>) =>
        pipe(
          Array.filter(sizes, Predicate.isNotNull),
          Array.match({ onEmpty: () => null, onNonEmpty: (all) => size(Array.max(all, Order.Number)) }),
        );
      return h.section.class("stack").children(
        h.h3(own.usage),
        Loaded(h, words, h.queries.usage, ({ diskLimit, diskMegabytes, trafficLimit, trafficMegabytes }) =>
          Facts(h, [
            [own.disk, used(diskMegabytes, diskLimit)],
            [own.traffic, used(trafficMegabytes, trafficLimit)],
          ]),
        ),
        // What was kept day by day is known even while the panel does not answer.
        Option.match(AsyncResult.value(h.queries.days), {
          onNone: () => null,
          onSome: (days) =>
            Facts(h, [
              [own.mostDisk, most(Array.map(days, ({ diskMegabytes }) => diskMegabytes))],
              [own.mostTraffic, most(Array.map(days, ({ trafficMegabytes }) => trafficMegabytes))],
            ]),
        }),
      );
    },
  })
  .pipe(Component.provide([GetUsage.layer, GetUsageDays.layer]));
