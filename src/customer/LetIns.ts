/**
 * Asks whoever is signed in whether a browser is theirs that has lost the
 * second step. It stands in front of every page, as the browser waits for some
 * minutes only.
 */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Dialog } from "#components/Dialog";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { LetInId } from "#domain/Ids";
import { type LetIn, LetInNumber } from "#domain/LettingIn";

import { commands, outside } from "./Client.ts";
import { CustomerRoute } from "./routes.ts";

class ListLetIns extends UiHttpApi.QueryService<ListLetIns>()("customer/ListLetIns", {
  ...outside,
  group: "self",
  endpoint: "letIns",
  refetchInterval: "15 seconds",
}) {}

class AnswerLetIn extends UiHttpApi.CommandService<AnswerLetIn>()("customer/AnswerLetIn", {
  ...commands,
  group: "self",
  endpoint: "letIn",
}) {}

const AnswerButton = Action.make(
  "AnswerLetInButton",
  Schema.Struct({ id: LetInId, number: Schema.NullOr(LetInNumber) }),
  { command: AnswerLetIn, args: ({ id, number }) => ({ params: { id }, payload: { number } }) },
);

const Message = UiSchema.TaggedEnum({
  Answered: { id: LetInId, isLetIn: Schema.Boolean },
  Closed: { id: Schema.NullOr(LetInId) },
});

export const LetIns = Html.component({
  name: "LetIns",
  props: Schema.Struct({}),
  model: Schema.Struct({
    /** Those that were answered or put aside here. */
    past: Schema.Array(LetInId),
    /** Whether one was refused just now. Then somebody else knows the password. */
    isRefused: Schema.Boolean,
  }),
  message: Message,
  reads: { words: Words },
  queries: { letIns: { query: ListLetIns, args: () => ({}) } },
})
  .make({
    init: () => ({ past: [], isRefused: false }),
    update: {
      Answered: ($, { id, isLetIn }) => ({ past: [...$.model.past, id], isRefused: !isLetIn }),
      Closed: ($, { id }) => ({ past: id === null ? $.model.past : [...$.model.past, id], isRefused: false }),
    },
    view: (h, { isRefused, past }) => {
      const { words } = h.reads;
      const { recover: own } = words.messages.entrance;
      const waiting = Option.getOrElse(AsyncResult.value(h.queries.letIns), Array.empty<LetIn>);
      const open = Option.getOrNull(Array.findFirst(waiting, ({ id }) => !Array.contains(past, id)));

      const refused = () =>
        h.div.class("front-body stack").children(
          h.p.class("notice notice-warn").attr("role", "status").children(own.refused),
          LinkButton(h, {
            label: own.change,
            look: "main",
            href: CustomerRoute.Security.href({ search: { edit: "password" } }),
          }),
        );

      const asking = ({ createdAt, device, id, ip, numbers }: LetIn) =>
        h.div.class("front-body stack").children(
          Facts(h, [
            [own.device, words.messages.device(device)],
            [own.network, ip],
            [own.asked, Moment(h, words, createdAt)],
          ]),
          // The window may open while somebody types, and no key that they press then must answer it.
          h.h3.attrs({ tabindex: "-1", autofocus: "" }).children(own.choose),
          h.div.class("numbers").children(
            ...Array.map(numbers, (number) =>
              AnswerButton(h, {
                key: `${number}`,
                props: { subject: { id, number }, label: `${number}` },
                onEmit: { Done: ({ result }) => Message.Answered({ id, isLetIn: result.isLetIn }) },
              }),
            ),
          ),
          AnswerButton(h, {
            key: "refuse",
            props: { subject: { id, number: null }, label: own.refuse, look: "bad" },
            onEmit: { Done: ({ result }) => Message.Answered({ id, isLetIn: result.isLetIn }) },
          }),
        );

      return Dialog(
        h,
        words,
        {
          title: own.request,
          isOpen: isRefused || open !== null,
          isQuestion: true,
          onClosed: Message.Closed({ id: isRefused ? null : (open?.id ?? null) }),
        },
        isRefused ? refused() : open !== null && asking(open),
      );
    },
  })
  .pipe(Component.provide([ListLetIns.layer, AnswerLetIn.layer]));
