/** The address at which other calendar programs get the calendar of whoever looks. It is only shown when they ask for it. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { CalendarAddress } from "#domain/Calendar";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

const group = "staffSignIn";

class GetCalendarSharing extends UiHttpApi.QueryService<GetCalendarSharing>()("staff/GetCalendarSharing", {
  ...queries,
  group,
  endpoint: "calendarSharing",
}) {}
class ShareCalendar extends UiHttpApi.CommandService<ShareCalendar>()("staff/ShareCalendar", {
  ...commands,
  group,
  endpoint: "shareCalendar",
}) {}
class UnshareCalendar extends UiHttpApi.CommandService<UnshareCalendar>()("staff/UnshareCalendar", {
  ...commands,
  group,
  endpoint: "unshareCalendar",
}) {}

const ShowButton = Action.make("ShowCalendarAddress", Schema.Null, { command: ShareCalendar, args: () => ({}) });
const EndButton = Action.make("EndCalendarAddress", Schema.Null, { command: UnshareCalendar, args: () => ({}) });

const Message = UiSchema.TaggedEnum({ Shown: { address: CalendarAddress }, Ended: {} });

export const Subscription = Html.component({
  name: "Subscription",
  /** An address keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ address: Schema.NullOr(CalendarAddress) }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { sharing: { query: GetCalendarSharing, args: () => ({}) } },
})
  .make({
    init: () => ({ address: null }),
    update: {
      Shown: (_, { address }) => ({ address }),
      Ended: () => ({ address: null }),
    },
    view: (h, { address }) => {
      const { texts, words } = h.reads;
      const { calendar: own } = texts.planning;
      return Part(
        h,
        { title: own.subscription },
        Loaded(h, words, h.queries.sharing, ({ isShared }) =>
          h.div.class("stack stack-s").children(
            h.div.class("row-apart").children(
              h.span(own.address),
              address === null &&
                ShowButton(h, {
                  props: { subject: null, label: own.showAddress, look: "text" },
                  onEmit: { Done: ({ result }) => Message.Shown({ address: result }) },
                }),
            ),
            address !== null && Copyable(h, { props: { text: Redacted.value(address.href) } }),
            address !== null && h.p.class("faint small").children(own.addressHint),
            isShared &&
              EndButton(h, {
                props: {
                  subject: null,
                  label: own.endAddress,
                  look: "text",
                  doubt: { question: own.endQuestion, consequence: own.endConsequence },
                },
                onEmit: { Done: () => Message.Ended() },
              }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCalendarSharing.layer, ShareCalendar.layer, UnshareCalendar.layer]));
