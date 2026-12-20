/** Everything that the operator sets up, with a field that finds it by what it is called or what it is for. */
import { Array, pipe, Schema, Struct } from "effect";
import { Html } from "effect/ui/html";

import { Directory } from "#components/Directory";
import { Page } from "#components/Page";
import { Section, sectionOf } from "#domain/Settings";

import * as Navigation from "../../Navigation.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const isRules = Schema.is(Section);

export const Setup = Html.component({
  name: "Setup",
  props: Schema.Struct({ route: StaffRoute.subset(["Setup"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit } = h.reads;
    const { frame, settings, setup, titles } = texts;
    const { hub } = setup;
    const groups = visit.session === null ? [] : Navigation.setupFor(visit.session);
    return Page(h, {
      props: { title: frame.areas.setup },
      view: (page) =>
        h.section.class("stack stack-l").children(
          page.title(h.h1),
          Directory(h, {
            props: {
              label: hub.find,
              groups: Array.map(groups, ({ group, places }) => ({
                title: hub.groups[group],
                places: Array.map(places, ({ href, icon, name, tag }) => ({
                  title: isRules(name) ? settings.section[name] : titles[tag],
                  about: hub.about[name],
                  icon,
                  href: href(),
                  contents: pipe(
                    Struct.keys(sectionOf),
                    Array.filter((rule) => sectionOf[rule] === name),
                    Array.map((rule) => settings.setting[rule].label),
                  ),
                })),
              })),
            },
          }),
        ),
    });
  },
});
