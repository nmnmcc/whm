/** What people will read when something happens, by the last time that it did. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { EventName } from "#domain/Hooks";
import { Language } from "#domain/Language";
import { countedDays } from "#domain/Notifications";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class PreviewEvent extends UiHttpApi.QueryService<PreviewEvent>()("staff/PreviewEvent", {
  ...queries,
  group: "hooks",
  endpoint: "preview",
}) {}

export const HookPreview = Html.component({
  name: "HookPreview",
  props: Schema.Struct({ event: EventName, language: Language }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    preview: {
      query: PreviewEvent,
      args: ({ props: { event, language } }) => ({ params: { event }, query: { language } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { hooks: own } = texts;
      const { event, language } = h.props;
      return Part(
        h,
        { title: `${own.preview}: ${own.name[event]}` },
        Loaded(h, words, h.queries.preview, (preview) =>
          h.div.children(
            preview === null
              ? h.p.class("faint").children(own.never(words.format.count(countedDays)))
              : h.div
                  .class("written stack")
                  .attr("lang", language)
                  .children(
                    h.strong(preview.title),
                    Facts(
                      h,
                      Array.map(preview.facts, ({ name, value }) => [name, value] as const),
                    ),
                    preview.link !== null && h.span(preview.link),
                  ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(PreviewEvent.layer));
