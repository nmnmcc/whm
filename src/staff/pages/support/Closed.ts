/** What there is to see of a ticket that is closed: how soon it was answered, how long it took, and what was said about the help. */
import { Array, DateTime, Number, Option, Predicate, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Figures } from "#components/Record";
import { Course, type Step } from "#components/Timeline";
import type { Wording } from "#components/Words";
import { firstAnswer, type OpinionView, type StaffTicketView } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { CustomerLink, type Reader } from "../../Links.ts";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** How good the help was on average, as far as anything was said about anybody. */
const averageOf = ({ scores }: OpinionView): number | null => {
  const given = Array.filter(Array.map(scores, Struct.get("score")), Predicate.isNotNull);
  return Array.isReadonlyArrayNonEmpty(given) ? Number.sumAll(given) / given.length : null;
};

/** The figures of a ticket that is done. */
export const ClosedFigures = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  visit: Reader,
  { assignee, closedAt, createdAt, opinion, replies, requester }: StaffTicketView,
) => {
  const { ticket: own, tickets } = texts.support;
  const { format } = words;
  const lasted = (until: DateTime.Utc) => format.duration(DateTime.distance(createdAt, until));
  const average = opinion === null ? null : averageOf(opinion);
  return Figures(h, [
    requester._tag === "Customer"
      ? [texts.titles.Customer, CustomerLink(h, words, visit, requester)]
      : [own.guest, requester.name],
    [tickets.assignee, assignee?.name ?? null],
    [own.firstAnswer, Option.getOrNull(Option.map(firstAnswer(replies), ({ createdAt: at }) => lasted(at)))],
    [own.took, closedAt === null ? null : lasted(closedAt)],
    [own.rating, average === null ? null : `${format.decimal(average)} / ${format.number(5)}`],
  ]);
};

/** Who closed it last, if a person did. */
export const closerOf = ({ events }: Pick<StaffTicketView, "events">): string | null =>
  Option.getOrNull(
    Option.flatMap(
      Array.findFirst(events, ({ activity }) => activity._tag === "TicketClosed"),
      ({ name }) => Option.fromNullishOr(name),
    ),
  );

/** What became of it from the day on which it was opened until it is deleted. */
export const ClosedCourse = <M>(
  h: Html.H<M>,
  { texts, words: { format } }: Reads,
  { closedAt, createdAt, ratedAt, removedOn, replies }: StaffTicketView,
) => {
  const { steps } = texts.support.ticket;
  const was = (name: string, at: DateTime.Utc | null): ReadonlyArray<Step> =>
    at === null ? [] : [{ when: "past", name, at: DateTime.formatIso(at), time: format.instant(at) }];
  return Course(h, [
    ...was(steps.opened, createdAt),
    ...was(steps.answered, Option.getOrNull(Option.map(firstAnswer(replies), Struct.get("createdAt")))),
    ...was(steps.closed, closedAt),
    ...was(steps.rated, ratedAt),
    ...(removedOn === null
      ? []
      : [{ when: "next" as const, name: steps.removed, at: removedOn, time: format.day(removedOn) }]),
  ]);
};
