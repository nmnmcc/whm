/** What stands in front of the payment methods before one is deleted: what it is, and what becomes of its charges. */
import { Array, pipe, Record, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Day, Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { PayMethodId } from "#domain/Ids";
import { Scheduled } from "#domain/Invoices";
import { PayMethodView } from "#domain/Payments";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { methodName } from "./Charged.ts";
import { OneMethodTable } from "./Scheduled.ts";

class RemovePayMethod extends UiHttpApi.CommandService<RemovePayMethod>()("customer/RemovePayMethod", {
  ...commands,
  group: "billing",
  endpoint: "removePayMethod",
}) {}

const RemoveButton = Action.make("RemoveButton", PayMethodId, {
  command: RemovePayMethod,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Removed: {} });

const { PayMethods: address } = Router.navigable(CustomerRoute);

export const RemoveMethod = Html.component({
  name: "RemoveMethod",
  props: Schema.Struct({
    method: PayMethodView,
    /** The charges to it that come. */
    charges: Schema.Array(Scheduled),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(address.replace().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, document } = words.messages;
      const own = texts.billing.payMethods;
      const { charges, method } = h.props;
      const { expires, id, keptAt, name } = method;
      const instead = pipe(
        charges,
        Array.groupBy(({ next }): string => next?.id ?? ""),
        Record.toEntries,
        Array.map(([next, moved]) => {
          const [first] = moved;
          const heading = first.next === null ? own.byHand : own.instead(methodName(first.next));
          return h.section
            .key(next)
            .class("stack")
            .children(h.h3(heading), OneMethodTable(h, words, texts, moved));
        }),
      );
      return h.div.class("stack stack-l").children(
        Facts(h, [
          [common.payMethods.name, name],
          [document.validUntil, expires === null ? null : words.format.month(CalendarDate.make(`${expires}-01`))],
          [common.payMethods.added, Day(h, words, words.format.dayOf(keptAt))],
        ]),
        ...instead,
        h.p(own.irrevocable),
        Finish(
          h,
          words,
          CustomerRoute.PayMethods.href(),
          RemoveButton(h, {
            props: { subject: id, label: common.remove, look: "bad" },
            onEmit: { Done: () => Message.Removed() },
          }),
          common.remove,
        ),
      );
    },
  })
  .pipe(Component.provide(RemovePayMethod.layer));
