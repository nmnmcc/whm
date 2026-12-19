/** What a service uses of its server. The panel tells it, which may take a while or fail. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";

import { outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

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
  queries: { usage: { query: GetUsage, args: ({ props: { id } }) => ({ params: { id } }) } },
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
      return h.section.class("stack").children(
        h.h3(own.usage),
        Loaded(h, words, h.queries.usage, ({ diskLimit, diskMegabytes, trafficLimit, trafficMegabytes }) =>
          Facts(h, [
            [own.disk, used(diskMegabytes, diskLimit)],
            [own.traffic, used(trafficMegabytes, trafficLimit)],
          ]),
        ),
      );
    },
  })
  .pipe(Component.provide(GetUsage.layer));
