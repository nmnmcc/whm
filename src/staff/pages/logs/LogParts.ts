/** How the entries of the logs look, in the list of all and wherever a few of them stand. */
import { Array, type DateTime } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { IconName } from "#components/Icon";
import { LineItem } from "#components/Lines";
import { Breaking, Moment, Status } from "#components/Show";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import { type ActivityEntry, codeOf, TimelineEntry } from "#domain/Logs";
import { activityText } from "#localization/ActivityText";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerLink, type Reader } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { outcomeMoods, senderNameIn, subjectIn } from "./IncomingParts.ts";
import { MailBadge } from "./MailParts.ts";
import { workName } from "./TroubleText.ts";

/** What happened, from all logs or from one. */
export class ListTimeline extends UiHttpApi.QueryService<ListTimeline>()("staff/ListTimeline", {
  ...queries,
  group: "logs",
  endpoint: "timeline",
}) {}

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

/** What an entry tells, in a few words. */
export const entryName = ({ texts, words }: Reads) =>
  TimelineEntry.match({
    Activity: ({ activity }) => activityText(words, activity),
    Call: ({ action, module }) => texts.logs.failures.about(moduleName(module, words.naming), action),
    Mail: ({ subject }) => subject,
    Incoming: (mail) => subjectIn(texts, mail),
    Failure: (failure) => workName({ texts, words }, failure),
    Mistake: ({ method, path, trace }) => texts.logs.failures.about(codeOf(trace), `${method} ${path}`),
  });

/** How it ended. What somebody did says so itself, as it can be that they were turned away. */
export const EntryState = <M>(h: Html.H<M>, { logs }: StaffTexts, entry: TimelineEntry) =>
  entry._tag === "Activity"
    ? null
    : entry._tag === "Mail"
      ? MailBadge(h, { logs }, entry)
      : entry._tag === "Incoming"
        ? Status(h, outcomeMoods[entry.outcome], logs.incoming.outcomes[entry.outcome])
        : entry._tag === "Call" && !entry.failed
          ? Status(h, "good", logs.calls.succeeded)
          : Status(h, "bad", logs.calls.failed);

/** Who did something, and with which key if it was a program. */
export const doerOf = ({ texts, words }: Reads, { actor, name, program }: ActivityEntry): string => {
  const doer = name ?? words.messages.vocabulary.actorKind[actor];
  return program === null ? doer : texts.logs.withKey(doer, program);
};

/** The same of any entry, or who wrote it. What nobody did wsctl has done by itself. */
export const actorOf = (reads: Reads, entry: TimelineEntry): string =>
  entry._tag === "Activity"
    ? doerOf(reads, entry)
    : entry._tag === "Incoming"
      ? senderNameIn(reads.texts, entry)
      : reads.words.messages.vocabulary.actorKind.system;

/** The page of an entry. One of a job that was given up says more, and there it is tried again. */
const entryPage = (entry: TimelineEntry): string =>
  entry._tag === "Failure"
    ? StaffRoute.Failure.href({ params: { id: entry.id } })
    : StaffRoute.LogEntry.href({ params: { id: entry.id } });

/** Some entries, each of which leads to all that it says. */
export const LogRows = <M>(
  h: Html.H<M>,
  reads: Reads & { readonly visit: Reader },
  entries: Array.NonEmptyReadonlyArray<TimelineEntry>,
) => {
  const { texts, visit, words } = reads;
  const { logs } = texts;
  const nameOf = entryName(reads);
  return Rows(h, words, {
    rows: entries,
    key: ({ id }) => id,
    columns: [
      { name: logs.entry, cell: (entry) => h.a.attr("href", entryPage(entry)).children(nameOf(entry)) },
      { name: logs.kind, isShort: true, cell: ({ _tag }) => logs.kinds[_tag] },
      {
        name: texts.titles.Customer,
        cell: (entry) =>
          entry._tag === "Mistake" || entry.customer === null ? null : CustomerLink(h, words, visit, entry.customer),
      },
      { name: logs.by, cell: (entry) => Breaking(h, actorOf(reads, entry)) },
      { name: logs.calls.result, isShort: true, cell: (entry) => EntryState(h, texts, entry) },
      { name: logs.when, isNumber: true, isShort: true, cell: ({ createdAt }) => Moment(h, words, createdAt) },
    ],
  });
};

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
