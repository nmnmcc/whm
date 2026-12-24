/** How the logs look: their entries by days, each of which may open beside the others. */
import { Array, type DateTime, Schema, Struct } from "effect";
import { UiHttpApi, UiSchema, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { IconName } from "#components/Icon";
import { LineItem } from "#components/Lines";
import { opensBeside } from "#components/Panes";
import { Empty } from "#components/Show";
import type { Wording } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";

/** What other systems were asked, and what they answered. */
export class ListCalls extends UiHttpApi.QueryService<ListCalls>()("staff/ListModuleCalls", {
  ...queries,
  group: "logs",
  endpoint: "calls",
}) {}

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
          .children(
            h.h2(name),
            h.ul
              .class("lines")
              .attr("aria-label", name)
              .children(...Array.map(ofDay, line)),
          );
      },
    ),
  );
};

interface Entry {
  readonly id: string;
  readonly title: string;
  /** Who and what it was about. */
  readonly about: ReadonlyArray<string>;
  readonly createdAt: DateTime.Utc;
  readonly icon: IconName;
}

const lineOf = ({ format }: Wording, { about, createdAt, icon, id, title }: Entry) => ({
  key: id,
  name: title,
  about: Array.join(
    Array.filter(about, (part) => part !== ""),
    " · ",
  ),
  icon,
  end: format.time(createdAt),
});

/** An entry that says everything in its line, and may lead to what it was about. */
export const LogLine = <M>(h: Html.H<M>, words: Wording, { href, ...entry }: Entry & { readonly href?: string }) =>
  LineItem(h, { ...lineOf(words, entry), href });

export const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String } });

/** Nothing is there. With filters that says little of the log itself. */
export const NoEntries = <M>(h: Html.H<M>, { messages }: Wording, filter: object) =>
  Empty(h, { text: Struct.keys(filter).length > 0 ? messages.common.notFound : messages.common.nothing });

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
    ...entry
  }: Entry & {
    readonly href: string;
    readonly isOpen: boolean;
    readonly isWide: boolean;
    readonly isBad?: boolean;
  },
) =>
  LineItem(h, {
    ...lineOf(words, entry),
    href,
    isCurrent: isOpen,
    link: isWide ? opensBeside(h.a, () => Message.Opened({ id: entry.id })) : h.a,
  }).class(isBad && "lines-bad");
