/** Everything that the operator sets up, with a field that finds it by what it is called or what it is for. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Directory } from "#components/Directory";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { sectionOf } from "#domain/Settings";

import * as Navigation from "../../Navigation.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetFirstSteps } from "../overview/Counts.ts";
import { OpenSteps } from "../overview/FirstSteps.ts";

export const Setup = Html.component({
  name: "Setup",
  props: Schema.Struct({ route: StaffRoute.subset(["Setup"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit, words: Words },
  queries: {
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit } = h.reads;
      const { frame, settings, setup } = texts;
      const { hub } = setup;
      const groups = visit.session === null ? [] : Navigation.setupFor(visit.session, visit.site);
      return Page(h, {
        props: { title: frame.areas.setup },
        view: (page) =>
          h.section.class("stack stack-l").children(
            page.title(h.h1),
            // Until they are done, the first steps come first.
            Option.match(AsyncResult.value(h.queries.steps), {
              onNone: () => null,
              onSome: (steps) => OpenSteps(h, h.reads, steps),
            }),
            Directory(h, {
              props: {
                label: hub.find,
                groups: Array.map(groups, ({ group, places }) => ({
                  title: hub.groups[group],
                  places: Array.map(places, ({ href, icon, name, tag }) => ({
                    title: Navigation.placeName(texts, { name, tag }),
                    about: hub.about[name],
                    icon,
                    href: href(),
                    contents: [
                      // The switch for all mails is there, too, but in no form.
                      ...(name === "mails" ? [setup.sending.label] : []),
                      ...pipe(
                        Struct.keys(sectionOf),
                        Array.filter((rule) => sectionOf[rule] === name),
                        Array.map((rule) => settings.setting[rule].label),
                      ),
                    ],
                  })),
                })),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetFirstSteps.layer));
