/** Puts what takes place at the same time side by side. */
import { Array, Number, Option, Order, pipe } from "effect";

/** From one minute of a day to another. */
export interface Stretch {
  readonly from: number;
  readonly until: number;
}

export interface Lane {
  /** In which lane it stands, the first being 0, and how many there are beside each other. */
  readonly lane: number;
  readonly lanes: number;
}

/** Gives each the first lane that is free when it begins. What has nothing beside it has all of the room. */
export const laned = <A extends Stretch>(all: ReadonlyArray<A>): ReadonlyArray<A & Lane> => {
  const byBegin = Array.sortBy(
    Order.mapInput(Order.Number, ({ from }: A) => from),
    Order.mapInput(Order.Number, ({ until }: A) => -until),
  )(all);
  // Those of a group overlap, one with the next, and nothing outside of it does.
  const groups = Array.reduce(byBegin, Array.empty<Array.NonEmptyReadonlyArray<A>>(), (before, one) =>
    Option.match(Array.last(before), {
      onNone: () => [[one]],
      onSome: (group) =>
        Array.some(group, ({ until }) => until > one.from)
          ? [...Array.dropRight(before, 1), Array.append(group, one)]
          : [...before, [one]],
    }),
  );
  return Array.flatMap(groups, (group) => {
    const { ends, placed } = Array.reduce(
      group,
      { ends: Array.empty<number>(), placed: Array.empty<{ readonly one: A; readonly lane: number }>() },
      (before, one) => {
        const lane = pipe(
          Array.findFirstIndex(before.ends, (end) => end <= one.from),
          Option.getOrElse(() => before.ends.length),
        );
        return {
          ends: [...Array.take(before.ends, lane), one.until, ...Array.drop(before.ends, lane + 1)],
          placed: [...before.placed, { one, lane }],
        };
      },
    );
    return Array.map(placed, ({ lane, one }) => ({ ...one, lane, lanes: Number.max(ends.length, 1) }));
  });
};
