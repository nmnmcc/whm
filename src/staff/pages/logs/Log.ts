/** How the logs look: their entries by days, and the one that is open beside the others. */
import { Adaptive, isAtLeast } from "@nmnmcc/material/adaptive/Breakpoint";
import { LinkButton } from "@nmnmcc/material/Button";
import { List, ListIcon, ListItem, ListItemLink } from "@nmnmcc/material/List";
import { Array, type DateTime, Schema, Struct } from "effect";
import { Command, UiSchema, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { PatchAddress } from "#components/Searching";
import { Empty } from "#components/Show";
import type { Wording } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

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

/** Shows another entry beside the list. The way back leads out of the log, and not through all that was looked at. */
export const opening = (id: string) => PatchAddress.make({ patch: { open: id }, isStep: false }).pipe(Command.asNoop);

/** Nothing is there. With filters that says little of the log itself. */
export const NoEntries = <M>(h: Html.H<M>, { messages }: Wording, filter: object, icon: string) =>
  Empty(h, { icon, text: Struct.keys(filter).length > 0 ? messages.common.notFound : messages.common.nothing });

/**
 * An entry that opens. Beside the list the page stays as it is, with the focus
 * on the line. In a narrow window the link leads away from the list.
 */
export const EntryLine = (
  h: Html.H<typeof Message.Type>,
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
    element: isWide
      ? h.a.on(
          "click",
          ({ alt, button, ctrl, meta, shift }) =>
            button === 0 && !alt && !ctrl && !meta && !shift ? Message.Opened({ id: line.id }) : undefined,
          { preventDefault: true },
        )
      : h.a,
  })
    .class(isBad && "log-bad")
    .key(line.id);

/** A list and one of its entries: beside each other in a wide window, and one at a time in others. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The page sees through it what both panes need.
export const Panes = <M, L extends View.Children<M>[number], E extends View.Children<M>[number]>(
  h: Html.H<M>,
  {
    back,
    entry,
    icon,
    list,
    none,
  }: {
    readonly list: (isWide: boolean) => L;
    /** The entry that is open, if there is one. */
    readonly entry: E | null;
    /** Leads to the list again where it is not there any more. */
    readonly back: { readonly label: string; readonly href: string };
    /** What stands beside the list while nothing is open. */
    readonly none: string;
    readonly icon: string;
  },
) =>
  Adaptive(h, {
    view: ({ breakpoint, root }) =>
      root(h.div)
        .class("panes", entry !== null && "panes-open")
        .children(
          h.div.class("pane-list").children(list(isAtLeast(breakpoint, "large"))),
          entry === null
            ? h.div
                .key("none")
                .class("pane-entry pane-none")
                .children(Empty(h, { icon, text: none }))
            : h.div
                .key("entry")
                .class("pane-entry")
                .children(
                  h.div
                    .class("pane-back")
                    .children(LinkButton(h, { label: back.label, icon: "arrow_back", color: "text", href: back.href })),
                  entry,
                ),
        ),
  });
