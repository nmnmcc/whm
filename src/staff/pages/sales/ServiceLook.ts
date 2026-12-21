/** Where the domain of a hosting service leads, and the certificate of its website. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { HostedLookFacts } from "#components/HostedLook";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";

import { queries } from "../../Client.ts";

class GetLook extends UiHttpApi.QueryService<GetLook>()("staff/GetLook", {
  ...queries,
  group: "staffHosted",
  endpoint: "look",
}) {}

export const ServiceLook = Html.component({
  name: "ServiceLook",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { look: { query: GetLook, args: ({ props }) => ({ params: { id: props.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      return h.section.class("stack").children(
        h.h2(words.messages.registry.hosted.title),
        Loaded(h, words, h.queries.look, (look) => HostedLookFacts(h, words, look)),
      );
    },
  })
  .pipe(Component.provide(GetLook.layer));
