/** What is left until a moment, second by second. Before the page has a clock, nobody knows. */
import { Clock, DateTime, Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Message = UiSchema.TaggedEnum({ Ticked: { seconds: Schema.Int } });

export const Countdown = Html.component({
  name: "Countdown",
  props: Schema.Struct({ until: Schema.DateTimeUtc }),
  model: Schema.Struct({ seconds: Schema.NullOr(Schema.Int) }),
  message: Message,
}).make({
  init: () => ({ seconds: null }),
  update: { Ticked: (_, { seconds }) => ({ seconds }) },
  subscriptions: ({ props: { until } }) => [
    Subscription.make("clock", DateTime.toEpochMillis(until), (moment) =>
      Stream.tick("1 second").pipe(
        Stream.mapEffect(() => Clock.currentTimeMillis),
        Stream.map((now) => Math.max(Math.ceil((moment - now) / 1000), 0)),
        Stream.takeUntil((seconds) => seconds === 0),
        Stream.map((seconds) => Message.Ticked({ seconds })),
      ),
    ),
  ],
  parts: (_, { seconds }) => ({ seconds }),
});
