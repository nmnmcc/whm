/** All the places where something is set up, beside each of them. In a small window they are behind the name of this one. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { SearchInput } from "#components/Control";
import { Icon } from "#components/Icon";
import { Words } from "#components/Words";

import * as Navigation from "./Navigation.ts";
import { GetSetupState } from "./pages/setup/Parts.ts";
import { StaffRoute } from "./routes.ts";
import { placesFound, rulesNamed } from "./SetupPlaces.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

const Message = UiSchema.TaggedEnum({
  ChangedRoute: { route: StaffRoute },
  Toggled: {},
  /** They look for a place, so the list opens with its field ready to be typed in. */
  LookedFor: {},
  Typed: { text: Schema.String },
  Focused: {},
});

const Field = Html.ref("Field", "input");

export const SetupColumn = Html.component({
  name: "SetupColumn",
  props: Schema.Struct({ route: StaffRoute }),
  model: Schema.Struct({
    route: StaffRoute,
    /** Whether the list is open in a small window. Otherwise it is always there. */
    isOpen: Schema.Boolean,
    text: Schema.String,
  }),
  message: Message,
  reads: { texts: Texts, visit: Visit, words: Words },
  queries: {
    state: { query: GetSetupState, args: ({ reads: { visit } }) => (visit.sees("Settings") ? {} : undefined) },
  },
})
  .make({
    init: ($) => ({ route: $.props.route, isOpen: false, text: "" }),
    update: {
      ChangedRoute: (_, { route }) => ({ route, isOpen: false, text: "" }),
      Toggled: ($) => ({ ...$.model, isOpen: !$.model.isOpen }),
      LookedFor: ($) => $.set({ ...$.model, isOpen: true }).run(HtmlCommand.focus(Field, () => Message.Focused())),
      Typed: ($, { text }) => ({ ...$.model, text }),
      Focused: ($) => $.model,
    },
    subscriptions: ({ model }) => [
      Router.subscription(StaffRoute, model.route, (route) => Message.ChangedRoute({ route })),
    ],
    view: (h, { isOpen, route, text }) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { hub, versions } = texts.setup;
      const groups = visit.session === null ? [] : Navigation.setupFor(visit.session, visit.site);
      const here = Navigation.setupOf(route);
      const found = placesFound(texts, groups, text);
      const isSought = String.isNonEmpty(String.trim(text));
      const rules = visit.sees("Settings") ? rulesNamed(texts, text) : [];
      const state = Option.getOrNull(AsyncResult.value(h.queries.state));
      const broken = state?.broken ?? 0;
      return h.div.class("setup-column").children(
        h.div.class("setup-here").children(
          h.button
            .class("setup-open")
            .attrs({ type: "button", "aria-expanded": `${isOpen}`, "aria-controls": h.id("places") })
            .on("click", () => Message.Toggled())
            .children(
              Option.match(here, {
                onNone: () => texts.frame.areas.setup,
                onSome: ({ group, place }) => `${hub.groups[group]} / ${Navigation.placeName(texts, place)}`,
              }),
              Icon(h, isOpen ? "up" : "down"),
            ),
          IconButton(h, { icon: "search", label: hub.find, onPress: Message.LookedFor() }),
        ),
        h.nav
          .class("setup-places", isOpen && "setup-places-open")
          .attrs({ id: h.id("places"), "aria-label": texts.frame.areas.setup })
          .children(
            SearchInput(h, {
              input: h.input.ref(Field),
              label: hub.find,
              value: text,
              onUpdate: (next) => Message.Typed({ text: next }),
            }),
            isSought &&
              Array.isReadonlyArrayNonEmpty(rules) &&
              h.p.children(
                h.a
                  .attr("href", StaffRoute.Setup.href({ search: { find: text } }))
                  .children(hub.fields(words.format.count(rules.length))),
              ),
            Array.isReadonlyArrayEmpty(found) && h.p.attr("role", "status").children(common.notFound),
            ...Array.map(found, ({ group, places, title }) =>
              h.details
                .key(group)
                .class("setup-group")
                .attr("open", isSought || Option.exists(here, (at) => at.group === group) ? "" : undefined)
                .children(
                  h.summary(
                    h.span(title),
                    group === "connections" &&
                      broken > 0 &&
                      h.span
                        .class("count")
                        .children(
                          h.span.attr("aria-hidden", "true").children(words.format.number(broken)),
                          h.span.class("unseen").children(hub.broken(words.format.count(broken))),
                        ),
                    Icon(h, "right"),
                  ),
                  h.ul.children(
                    ...Array.map(places, ({ contents, href, name, title: label }) =>
                      h.li.key(name).children(
                        h.a
                          .attrs({
                            href: href(),
                            "aria-current": Option.match(here, {
                              onNone: () => undefined,
                              onSome: ({ place }) =>
                                place.name !== name ? undefined : route._tag === place.tag ? "page" : "true",
                            }),
                          })
                          .children(label),
                        isSought && Array.isReadonlyArrayNonEmpty(contents) && h.span(words.format.list(contents)),
                      ),
                    ),
                  ),
                ),
            ),
            state !== null &&
              h.ul
                .class("setup-more")
                .children(
                  state.drafts > 0 &&
                    h.li.children(
                      h.a
                        .attr("href", StaffRoute.SettingsDraft.href())
                        .children(versions.drafts(words.format.number(state.drafts))),
                    ),
                  h.li.children(
                    h.a
                      .attr("href", StaffRoute.SettingsVersions.href())
                      .children(versions.version(words.format.number(state.version.number))),
                  ),
                ),
          ),
      );
    },
  })
  .pipe(Component.provide(GetSetupState.layer));
