/** Everything outside that wsctl depends on: how it is, and how it was in the last 24 hours. */
import { Array, Duration, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { keyOf } from "#domain/Connections";
import type { Slot, SystemView } from "#domain/Systems";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { nameOf, placeOf, State } from "../setup/ConnectionParts.ts";

class ListSystems extends UiHttpApi.QueryService<ListSystems>()("staff/ListSystems", {
  ...queries,
  group: "overview",
  endpoint: "systems",
  // The servers are looked at as often.
  refetchInterval: "1 minute",
}) {}

type What = SystemView["what"];

const keyOfSystem = (what: What): string => {
  if (what._tag === "Server") return `${what.id}:${what.check}`;
  return what._tag === "Panel" ? what.id : keyOf(what);
};

/** What it is called, and the page about it. */
const named = (words: Wording, { health: { health: own } }: StaffTexts, what: What) => {
  if (what._tag !== "Server" && what._tag !== "Panel") return { name: nameOf(words, what), href: placeOf(what) };
  const part =
    what._tag === "Server" ? words.messages.vocabulary.serverPart[what.check] : moduleName(what.module, words.naming);
  return { name: own.at(what.name, part), href: StaffRoute.Server.href({ params: { id: what.id } }) };
};

const looks = { answered: "day-good", silent: "day-failed", unasked: "day-unused" } as const satisfies Readonly<
  Record<Slot, string>
>;

/** The halves of the hours as small bars. Who hears the page is told in how many there was no answer. */
export const Slots = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { health: { health: own } }: StaffTexts,
  slots: SystemView["slots"],
) => {
  const label = own.silent(format.count(Array.countBy(slots, (slot) => slot === "silent")));
  return h.span
    .class("days days-slots")
    .attrs({ role: "img", "aria-label": label, title: label })
    .children(...Array.map(slots, (slot, index) => h.span.key(`${index}`).class(looks[slot])));
};

export const Systems = Html.component({
  name: "Systems",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { systems: { query: ListSystems, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { health: own } = texts.health;
      const { format } = words;
      return Part(
        h,
        { title: own.systems },
        Loaded(h, words, h.queries.systems, (systems) =>
          Table(h, words, {
            rows: systems,
            key: ({ what }) => keyOfSystem(what),
            empty: { text: texts.connections.none, add: null },
            columns: [
              {
                name: own.part,
                cell: ({ what }) => {
                  const { href, name } = named(words, texts, what);
                  const isAtServer = what._tag === "Server" || what._tag === "Panel";
                  return visit.sees(isAtServer ? "Server" : "Connections")
                    ? h.a.attr("href", href).children(name)
                    : name;
                },
              },
              {
                name: texts.setup.state,
                cell: ({ secretEndsOn, state, trouble }) =>
                  state === null
                    ? Status(h, "quiet", own.unasked)
                    : State(h, words, texts, { state, trouble, secretEndsOn }),
              },
              { name: own.day, cell: ({ slots }) => Slots(h, words, texts, slots) },
              {
                name: own.response,
                isNumber: true,
                cell: ({ answered }) =>
                  answered === null || answered.took === null ? null : format.duration(Duration.millis(answered.took)),
              },
              { name: own.checkedAt, cell: ({ answered }) => answered && Moment(h, words, answered.at) },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([ListSystems.layer]));
