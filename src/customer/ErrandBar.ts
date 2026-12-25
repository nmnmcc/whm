/** Stands above every page while staff are in an account in the place of its customer: as whom, how far and how long. */
import { Clock, DateTime, Effect, Schema, Stream } from "effect";
import { Command, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Countdown } from "#components/Countdown";
import { Icon } from "#components/Icon";
import { Leave } from "#components/Leave";
import { SignOut } from "#components/SignOut";
import { Words } from "#components/Words";
import { Errand } from "#domain/Access";
import { setOf } from "#domain/ContactRights";
import { CustomerId } from "#domain/Ids";
import { StaffRoute } from "#staff/routes";

import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

const Message = UiSchema.TaggedEnum({ Ended: {} });

export const ErrandBar = Html.component({
  name: "ErrandBar",
  props: Schema.Struct({ account: CustomerId, errand: Errand }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => null,
  // The staff go on where they came from.
  update: {
    Ended: ($) =>
      $.run(Leave.make({ to: StaffRoute.Customer.href({ params: { id: $.props.account } }) }).pipe(Command.asNoop)),
  },
  subscriptions: ({ props: { errand } }) => [
    Subscription.make("end", DateTime.toEpochMillis(errand.endsAt), (end) =>
      Stream.fromEffect(Effect.flatMap(Clock.currentTimeMillis, (now) => Effect.sleep(Math.max(end - now, 0)))).pipe(
        Stream.map(() => Message.Ended()),
      ),
    ),
  ],
  view: (h) => {
    const { texts, visit, words } = h.reads;
    const { account, errand } = h.props;
    const { session } = visit;
    const { errand: own } = texts.frame;
    const { rights, vocabulary } = words.messages;
    const member = session?.as._tag === "Contact" ? session.as : null;
    return h.aside
      .class("errand")
      .attr("aria-label", own.title)
      .children(
        Icon(h, "eye"),
        h.strong.class("cut").children(member?.name ?? session?.name),
        h.p.children(
          h.span(member === null ? rights.owner : vocabulary.permissionSet[setOf(session?.permissions ?? [])]),
          h.span(errand.mayChange ? own.mayChange : own.readOnly),
          Countdown(h, {
            props: { until: errand.endsAt },
            view: ({ seconds }) =>
              h.span.attr("role", "timer").children(seconds !== null && own.left(words.format.countdown(seconds))),
          }),
        ),
        !errand.mayChange &&
          h.a
            .attrs({
              href: StaffRoute.Customer.href({
                params: { id: account },
                search: { form: "act", ...(member === null ? {} : { as: member.id }) },
              }),
              rel: "external",
            })
            .children(own.allow),
        SignOut(h, {
          props: { subject: "customer", label: own.end, look: "text" },
          onEmit: { Done: () => Message.Ended() },
        }),
      );
  },
});
