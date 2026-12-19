/** How single values are shown, the same on every page. */
import { Array, DateTime, Predicate } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { CalendarDate } from "#domain/CalendarDate";

import type { Wording } from "./Words.ts";

/** A moment, as the clocks of the reader show it. */
export const Moment = <M>(h: Html.H<M>, { format }: Wording, at: DateTime.Utc) =>
  h.time.attr("datetime", DateTime.formatIso(at)).children(format.instant(at));

export const Day = <M>(h: Html.H<M>, { format }: Wording, day: CalendarDate) =>
  h.time.attr("datetime", day).children(format.day(day));

export type Mood = "bad" | "good" | "quiet" | "warn";

/** The state that something is in. It is a word; the colour only repeats it. */
export const Badge = <M>(h: Html.H<M>, mood: Mood, text: string) =>
  h.span.class(mood === "quiet" ? "badge" : `badge badge-${mood}`).children(text);

/** Names with what they stand for. Those without anything are left out. */
export const Facts = <M, C extends View.Content<M>>(
  h: Html.H<M>,
  facts: ReadonlyArray<readonly [name: string, value: C | null]>,
) =>
  h.dl
    .class("facts")
    .children(
      Array.flatMap(facts, ([name, value]) =>
        Predicate.isNull(value) ? [] : [h.dt.key(`${name} name`).children(name), h.dd.key(name).children(value)],
      ),
    );

/** Leads through a list in parts. `next` is the page with older entries, and `first` the one with the newest. */
export const Pager = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { first, next }: { readonly first: string | null; readonly next: string | null },
) =>
  first === null && next === null
    ? null
    : h.nav
        .class("row")
        .attr("aria-label", common.pages)
        .children(
          first !== null && h.a.class("button").attr("href", first).children(common.newest),
          next !== null && h.a.class("button").attr("href", next).children(common.older),
        );
