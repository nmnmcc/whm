/** Everything that the operator sets up, with what is set now, and a field that finds a place by what is set there. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton, LinkButton } from "#components/Button";
import { SearchInput } from "#components/Control";
import { Lines } from "#components/Lines";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";

import * as Navigation from "../../Navigation.ts";
import { StaffRoute } from "../../routes.ts";
import { placesFound } from "../../SetupPlaces.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetFirstSteps } from "../overview/Counts.ts";
import { OpenSteps } from "../overview/FirstSteps.ts";
import { type CurrentValues, currentValues } from "./CurrentValues.ts";
import { GetSettings, GetSetupState } from "./Parts.ts";

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  /** In a small window the places of one group are shown at a time. */
  Unfolded: { group: Schema.String },
});

export const Setup = Html.component({
  name: "Setup",
  props: Schema.Struct({ route: StaffRoute.subset(["Setup"]) }),
  model: Schema.Struct({ text: Schema.String, unfolded: Schema.NullOr(Schema.String) }),
  message: Message,
  reads: { texts: Texts, visit: Visit, words: Words },
  queries: {
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
    settings: { query: GetSettings, args: ({ reads: { visit } }) => (visit.sees("Settings") ? {} : undefined) },
    state: { query: GetSetupState, args: ({ reads: { visit } }) => (visit.sees("Settings") ? {} : undefined) },
  },
})
  .make({
    init: () => ({ text: "", unfolded: null }),
    update: {
      Typed: ($, { text }) => ({ ...$.model, text }),
      Unfolded: ($, { group }) => ({ ...$.model, unfolded: $.model.unfolded === group ? null : group }),
    },
    view: (h, { text, unfolded }) => {
      const { texts, visit, words } = h.reads;
      const { hub, versions } = texts.setup;
      const { common } = words.messages;
      const groups = visit.session === null ? [] : Navigation.setupFor(visit.session, visit.site);
      const found = placesFound(texts, groups, text);
      const isSought = String.isNonEmpty(String.trim(text));
      const state = Option.getOrNull(AsyncResult.value(h.queries.state));
      const now: CurrentValues = Option.match(AsyncResult.value(h.queries.settings), {
        onNone: () => ({}),
        onSome: (rules) => (state === null ? {} : currentValues(words, texts, rules, state)),
      });
      return Page(h, {
        props: { title: texts.frame.areas.setup },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions:
                state === null
                  ? []
                  : [
                      state.drafts > 0 &&
                        LinkButton(h, {
                          label: versions.publish(words.format.count(state.drafts)),
                          href: StaffRoute.SettingsDraft.href(),
                          look: "main",
                        }),
                      LinkButton(h, {
                        label: texts.titles.SettingsVersions,
                        href: StaffRoute.SettingsVersions.href(),
                        icon: "schedule",
                      }),
                    ],
            }),
            state !== null &&
              state.version !== null &&
              Figures(h, [
                [
                  versions.current,
                  h.a
                    .attr("href", StaffRoute.SettingsVersions.href())
                    .children(words.format.number(state.version.number)),
                ],
                [versions.publishedAt, Moment(h, words, state.version.publishedAt)],
                [texts.setup.roles.staff, state.version.admin ?? "–"],
                [
                  texts.titles.SettingsDraft,
                  h.a
                    .attr("href", StaffRoute.SettingsDraft.href())
                    .children(common.unsaved(words.format.count(state.drafts))),
                ],
              ]),
            // Until they are done, the first steps come first.
            Option.match(AsyncResult.value(h.queries.steps), {
              onNone: () => null,
              onSome: (steps) => OpenSteps(h, h.reads, steps),
            }),
            h.search
              .class("card")
              .children(
                SearchInput(h, { label: hub.find, value: text, onUpdate: (next) => Message.Typed({ text: next }) }),
              ),
            Array.isReadonlyArrayEmpty(found)
              ? h.p.class("empty").attr("role", "status").children(common.notFound)
              : h.div.class("directory").children(
                  ...Array.map(found, ({ group, places, title }) => {
                    const isUnfolded = isSought || unfolded === group;
                    const list = h.id(`group-${group}`);
                    return h.section
                      .key(group)
                      .id(group)
                      .class("stack setup-part", isUnfolded && "setup-part-unfolded")
                      .children(
                        h.div.class("row-apart").children(
                          h.h2(title),
                          h.span.class("setup-part-size").children(words.format.number(places.length)),
                          IconButton(h, {
                            icon: isUnfolded ? "up" : "down",
                            label: title,
                            isBare: true,
                            onPress: Message.Unfolded({ group }),
                          }).attrs({ "aria-expanded": `${isUnfolded}`, "aria-controls": list }),
                        ),
                        Lines(
                          h,
                          title,
                          Array.map(places, (place) => ({
                            key: place.name,
                            name: place.title,
                            href: place.href(),
                            // Whoever looks for something is told that it is there, and others what is set.
                            about: isSought ? words.format.list(place.contents) : now[place.name],
                          })),
                        ).id(list),
                      );
                  }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetFirstSteps.layer, GetSettings.layer, GetSetupState.layer]));
