/** Tells who may do everything that a newer release of wsctl is out. Updating is theirs to do. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Card, CardActions, CardContent, CardHeadline, CardSupportingText } from "@nmnmcc/material/Card";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetNewRelease extends UiHttpApi.QueryService<GetNewRelease>()("staff/GetNewRelease", {
  ...queries,
  group: "releases",
  endpoint: "newRelease",
}) {}

export const NewRelease = Html.component({
  name: "NewRelease",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { release: { query: GetNewRelease, args: ({ reads: { visit } }) => (visit.may("all") ? {} : undefined) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { format } = h.reads.words;
      const own = h.reads.texts.overview.newRelease;
      // Nothing is said while there is no newer release, nor when it cannot be known: that is no news for the first page.
      return Option.match(Option.flatMap(AsyncResult.value(h.queries.release), Option.fromNullishOr), {
        onNone: () => View.text(""),
        onSome: ({ address, publishedAt, running, version }) =>
          Card(h, { variant: "outlined" })
            .class("narrow")
            .children(
              CardContent(h).children(
                CardHeadline(h, { title: own.title(version) }),
                CardSupportingText(h).children(own.about(running, format.day(format.dayOf(publishedAt)))),
                CardActions(h).children(
                  LinkButton(h, { label: own.whatIsNew, icon: "new_releases", color: "tonal", href: address }).attr(
                    "rel",
                    "external",
                  ),
                ),
              ),
            ),
      });
    },
  })
  .pipe(Component.provide([GetNewRelease.layer]));
