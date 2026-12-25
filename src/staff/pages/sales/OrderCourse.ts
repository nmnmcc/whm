/** What has become of an order: when it was placed, paid and accepted, how it stands, and when more is due for it. */
import { Array, DateTime, Option, Order } from "effect";
import type { Html } from "effect/ui/html";

import { Course, type Step } from "#components/Timeline";
import { type CalendarDate, isBefore } from "#domain/CalendarDate";
import { isBeginning } from "#domain/Job";
import type { StaffOrderView } from "#domain/Orders";

import { type Reads, stateNames } from "./OrderParts.ts";

/** Something at its time, as long as that is known. */
interface Dated extends Omit<Step, "when"> {
  readonly day: CalendarDate;
}

const step =
  (when: Step["when"]) =>
  ({ at, name, time }: Dated): Step => ({ when, name, at, time });

export const OrderCourse = <M>(
  h: Html.H<M>,
  { texts, words }: Omit<Reads, "visit">,
  { acceptedAt, dueOn, failures, payment, placedAt, renewsOn, state }: StaffOrderView,
) => {
  const { format, today } = words;
  const { document } = words.messages;
  const { renewal, steps } = texts.sales.order;
  const onDay = (name: string, day: CalendarDate | null): ReadonlyArray<Dated> =>
    day === null ? [] : [{ name, day, at: day, time: format.day(day) }];
  const atMoment = (name: string, moment: DateTime.Utc | null): ReadonlyArray<Dated> =>
    moment === null
      ? []
      : [{ name, day: format.dayOf(moment), at: DateTime.formatIso(moment), time: format.instant(moment) }];

  const due = onDay(document.dueOn, dueOn);
  const isLate = dueOn !== null && isBefore(dueOn, today);
  // It may be paid before it is accepted or after that.
  const past = Array.sortWith(
    [
      ...atMoment(steps.placed, placedAt),
      ...onDay(steps.paid, payment?.paidOn ?? null),
      ...atMoment(steps.accepted, acceptedAt),
      ...(isLate ? due : []),
    ],
    ({ day }) => day,
    Order.String,
  );
  const name = stateNames({ texts, words })[state];
  const now =
    state === "failed"
      ? atMoment(
          name,
          Option.match(
            Array.findFirst(failures, ({ task }) => isBeginning(task)),
            { onNone: () => null, onSome: ({ createdAt }) => createdAt },
          ),
        )
      : state === "pending" || state === "unpaid"
        ? onDay(name, today)
        : [];
  const next = [...(isLate ? [] : due), ...onDay(renewal, renewsOn)];
  return Course(h, [
    ...Array.map(past, step("past")),
    ...Array.map(now, step("now")),
    ...Array.map(next, step("next")),
  ]);
};
