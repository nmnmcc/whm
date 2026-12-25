/** What time it is on a page where a timer runs. While none does, it is as late as it was when the page was opened. */
import { DateTime, Duration, Effect, Schedule, Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";

import { Words } from "#components/Words";

const Message = UiSchema.TaggedEnum({ Passed: { now: Schema.DateTimeUtc } });

/** Time is shown in minutes. */
const pulse = Schedule.spaced(Duration.seconds(20));

const passed = Effect.map(DateTime.now, (now) => Message.Passed({ now }));

export const Clock = Component.define({
  name: "Clock",
  props: Schema.Struct({ isRunning: Schema.Boolean }),
  model: Schema.Struct({ now: Schema.NullOr(Schema.DateTimeUtc) }),
  message: Message,
  reads: { words: Words },
  shares: ({ model: { now }, reads: { words } }): { readonly now: DateTime.Utc } => ({ now: now ?? words.openedAt }),
}).make({
  init: () => ({ now: null }),
  update: { Passed: (_, { now }) => ({ now }) },
  subscriptions: ({ props: { isRunning } }) => [
    isRunning &&
      Subscription.make("passing", null, () =>
        Stream.concat(Stream.succeed(0), Stream.fromSchedule(pulse)).pipe(Stream.mapEffect(() => passed)),
      ),
  ],
});
