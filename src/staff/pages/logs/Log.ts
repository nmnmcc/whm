/** How the logs look: their entries by days, each of which may open beside the others. */
import { List, ListIcon, ListItem, ListItemLink } from "@nmnmcc/material/List";
import { Array, type DateTime, Schema, Struct } from "effect";
import { UiSchema, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Empty } from "#components/Show";
import type { Wording } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { opensBeside } from "../../Panes.ts";

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

/** Entries of one day stand together, so that for each of them the time is enough. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The page sees through it what its lines need.
export const Days = <M, A extends { readonly createdAt: DateTime.Utc }, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  { texts: { logs }, words: { format, openedAt } }: Reads,
  entries: Array.NonEmptyReadonlyArray<A>,
  line: (entry: A) => C,
) => {
  const today = format.dayOf(openedAt);
  const yesterday = addDays(today, -1);
  return h.div.class("stack").children(
    ...Array.map(
      Array.groupWith(entries, (one, other) => format.dayOf(one.createdAt) === format.dayOf(other.createdAt)),
      (ofDay) => {
        const day = format.dayOf(ofDay[0].createdAt);
        const name = day === today ? logs.today : day === yesterday ? logs.yesterday : format.day(day);
        return h.section
          .key(day)
          .class("log-day")
          .children(h.h2(name), List(h, { label: name, variant: "segmented" }).children(...Array.map(ofDay, line)));
      },
    ),
  );
};

interface Line {
  readonly id: string;
  readonly title: string;
  /** Who and what it was about. */
  readonly about: ReadonlyArray<string>;
  readonly createdAt: DateTime.Utc;
  readonly icon: string;
}

const partsOf = <M>(h: Html.H<M>, { format }: Wording, { about, createdAt, icon, title }: Line) => ({
  headline: title,
  supportingText: Array.join(
    Array.filter(about, (part) => part !== ""),
    " · ",
  ),
  leading: [ListIcon(h, icon)],
  trailingText: format.time(createdAt),
});

/** An entry that says everything in its line, and may lead to what it was about. */
export const LogLine = <M>(h: Html.H<M>, words: Wording, { href, ...line }: Line & { readonly href?: string }) =>
  href === undefined
    ? ListItem(h, partsOf(h, words, line)).key(line.id)
    : ListItemLink(h, { ...partsOf(h, words, line), href }).key(line.id);

export const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String } });

/** Nothing is there. With filters that says little of the log itself. */
export const NoEntries = <M>(h: Html.H<M>, { messages }: Wording, filter: object, icon: string) =>
  Empty(h, { icon, text: Struct.keys(filter).length > 0 ? messages.common.notFound : messages.common.nothing });

/**
 * An entry that opens. Beside the list the page stays as it is, with the focus
 * on the line. In a narrow window the link leads away from the list.
 */
export const EntryLine = <M>(
  h: Html.H<M | typeof Message.Type>,
  words: Wording,
  {
    href,
    isBad = false,
    isOpen,
    isWide,
    ...line
  }: Line & {
    readonly href: string;
    readonly isOpen: boolean;
    readonly isWide: boolean;
    readonly isBad?: boolean;
  },
) =>
  ListItemLink(h, {
    ...partsOf(h, words, line),
    href,
    current: isOpen,
    element: isWide ? opensBeside(h.a, () => Message.Opened({ id: line.id })) : h.a,
  })
    .class(isBad && "log-bad")
    .key(line.id);
