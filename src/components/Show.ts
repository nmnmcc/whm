/** How single values are shown, the same on every page. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { Array, DateTime, String } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { CalendarDate } from "#domain/CalendarDate";
import type { Hue } from "#domain/Vocabulary";

import { Opening } from "./Opening.ts";
import type { Wording } from "./Words.ts";

/** A moment, as the clocks of the reader show it. */
export const Moment = <M>(h: Html.H<M>, { format }: Wording, at: DateTime.Utc) =>
  h.time.attr("datetime", DateTime.formatIso(at)).children(format.instant(at));

export const Day = <M>(h: Html.H<M>, { format }: Wording, day: CalendarDate) =>
  h.time.attr("datetime", day).children(format.day(day));

/**
 * An address, a host or a name of a company. It goes on in the next line only where one of its parts ends, and what
 * still finds no room is cut.
 */
export const Breaking = <M>(h: Html.H<M>, text: string) =>
  h.span
    .class("breaking")
    .children(
      ...Array.flatMap(String.split(text, /(?<=[@.-])/u), (part, index) => (index === 0 ? [part] : [h.wbr, part])),
    );

/** A text in one line. What finds no room is there for whoever points at it. */
export const Cut = <M>(h: Html.H<M>, text: string) => h.div.class("cut").attr("title", text).children(text);

export type Mood = "bad" | "good" | "quiet" | "warn";

/** The state that something is in. It is a word; the colour only repeats it. */
export const Badge = <M>(h: Html.H<M>, mood: Mood, text: string) =>
  h.span.class(mood === "quiet" ? "badge" : `badge badge-${mood}`).children(text);

/** A name in the colour that the operator gave to what it names. */
export const Tag = <M>(h: Html.H<M>, hue: Hue | null, name: string) =>
  h.span.class(hue === null ? "tag" : `tag tag-${hue}`).children(name);

/** What stands where there is nothing yet: what would be there, and the way to the first one. */
export const Empty = <M>(
  h: Html.H<M>,
  {
    add,
    icon,
    text,
  }: { readonly icon: string; readonly text: string; readonly add?: { readonly label: string; readonly href: string } },
) =>
  h.div.class("empty").children(
    Icon(h, icon),
    h.p(text),
    // Who may not add anything does not see the way to it.
    add !== undefined && Opening(h, { key: "first", props: { ...add, look: "first", icon: "add" } }),
  );

/** Names with what they stand for. Those without anything are left out. */
export const Facts = <M, const Values extends ReadonlyArray<View.Children<M>[number]>>(
  h: Html.H<M>,
  facts: { readonly [Index in keyof Values]: readonly [name: string, value: Values[Index]] },
) => {
  const all: ReadonlyArray<readonly [name: string, value: Values[number]]> = facts;
  return h.dl
    .class("facts")
    .children(
      ...Array.flatMap(all, ([name, value]) =>
        value === null || value === "" ? [] : [h.dt.key(`${name} name`).children(name), h.dd.key(name).children(value)],
      ),
    );
};

/** Leads through a list in parts: from the part that begins before an entry to the one after it, and to the newest. */
export const Pager = <M, Place>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  current: Place | undefined,
  next: Place | undefined,
  href: (more: { readonly before?: Place }) => string,
) =>
  current === undefined && next === undefined
    ? null
    : h.nav
        .class("pager")
        .attr("aria-label", common.pages)
        .children(
          current !== undefined &&
            LinkButton(h, { label: common.newest, icon: "first_page", color: "text", href: href({}) }),
          next !== undefined &&
            LinkButton(h, { label: common.older, icon: "chevron_right", color: "tonal", href: href({ before: next }) }),
        );
