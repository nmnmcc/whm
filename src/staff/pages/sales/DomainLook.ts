/** Where a domain leads, and the certificate of its website, wherever that is. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LookFacts } from "#components/HostedLook";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { DomainId } from "#domain/Ids";

import { queries } from "../../Client.ts";

class GetDomainLook extends UiHttpApi.QueryService<GetDomainLook>()("staff/GetDomainLook", {
  ...queries,
  group: "staffDomains",
  endpoint: "look",
}) {}

export const DomainLook = Html.component({
  name: "DomainLook",
  props: Schema.Struct({ id: DomainId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { look: { query: GetDomainLook, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      return Part(
        h,
        { title: words.messages.registry.hosted.title },
        Loaded(h, words, h.queries.look, (look) => LookFacts(h, words, look)),
      );
    },
  })
  .pipe(Component.provide(GetDomainLook.layer));
