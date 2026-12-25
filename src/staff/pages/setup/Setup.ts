/** Everything that the operator sets up, with what is set now, and a field that finds a place by what is set there. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton, LinkButton } from "#components/Button";
import { finding } from "#components/Directory";
import { Filter, FilterText } from "#components/Filter";
import { Lines } from "#components/Lines";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";
import { TemplateName } from "#domain/Templates";

import * as Navigation from "../../Navigation.ts";
import { StaffRoute } from "../../routes.ts";
import { placesBesideRules, rulesNamed } from "../../SetupPlaces.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetFirstSteps } from "../overview/Counts.ts";
import { OpenSteps } from "../overview/FirstSteps.ts";
import { type CurrentValues, currentValues } from "./CurrentValues.ts";
import { GetSettings, GetSetupState } from "./Parts.ts";
import { RulesFound } from "./RulesFound.ts";

const Message = UiSchema.TaggedEnum({
  /** In a small window the places of one group are shown at a time. */
  Unfolded: { group: Schema.String },
});

export const Setup = Html.component({
  name: "Setup",
  props: Schema.Struct({ route: StaffRoute.subset(["Setup"]) }),
  model: Schema.Struct({ unfolded: Schema.NullOr(Schema.String) }),
  message: Message,
  reads: { texts: Texts, visit: Visit, words: Words },
  queries: {
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
    settings: { query: GetSettings, args: ({ reads: { visit } }) => (visit.sees("Settings") ? {} : undefined) },
    state: { query: GetSetupState, args: ({ reads: { visit } }) => (visit.sees("Settings") ? {} : undefined) },
  },
})
  .make({
    init: () => ({ unfolded: null }),
    update: {
      Unfolded: ($, { group }) => ({ unfolded: $.model.unfolded === group ? null : group }),
    },
    view: (h, { unfolded }) => {
      const { texts, visit, words } = h.reads;
      const { hub, versions } = texts.setup;
      const { common } = words.messages;
      const groups = visit.session === null ? [] : Navigation.setupFor(visit.session, visit.site);
      const text = String.trim(h.props.route.search.find ?? "");
      const isSought = String.isNonEmpty(text);
      const rules = isSought && visit.sees("Settings") ? rulesNamed(texts, text) : [];
      const templates =
        isSought && visit.sees("MailTemplate")
          ? Array.filter(TemplateName.literals, (message) => finding(text)(texts.templates.title[message]))
          : [];
      const found = placesBesideRules(texts, groups, text);
      const state = Option.getOrNull(AsyncResult.value(h.queries.state));
      const now: CurrentValues = Option.match(AsyncResult.value(h.queries.settings), {
        onNone: () => ({}),
        onSome: (settings) => (state === null ? {} : currentValues(words, texts, settings, state)),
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
            !isSought &&
              state !== null &&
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
            !isSought &&
              Option.match(AsyncResult.value(h.queries.steps), {
                onNone: () => null,
                onSome: (steps) => OpenSteps(h, h.reads, steps),
              }),
            Filter(h, FilterText({ label: hub.find, name: "find", value: h.props.route.search.find })),
            Array.isReadonlyArrayNonEmpty(rules) && RulesFound(h, { props: { rules } }),
            Array.isReadonlyArrayEmpty(found)
              ? Array.isReadonlyArrayEmpty(rules) &&
                  Array.isReadonlyArrayEmpty(templates) &&
                  h.p.class("empty").attr("role", "status").children(common.notFound)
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
            Array.isReadonlyArrayNonEmpty(templates) &&
              Part(
                h,
                { title: texts.titles.MailTemplates },
                Lines(
                  h,
                  texts.titles.MailTemplates,
                  Array.map(templates, (message) => ({
                    key: message,
                    name: texts.templates.title[message],
                    href: StaffRoute.MailTemplate.href({ params: { message } }),
                  })),
                ),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetFirstSteps.layer, GetSettings.layer, GetSetupState.layer]));
