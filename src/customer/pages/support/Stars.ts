/** Says with one to five stars how good an answer was. It can be changed at any time. */
import { IconButton } from "@nmnmcc/material/IconButton";
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Failure } from "#components/Failure";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { TicketReplyId } from "#domain/Ids";
import { Rating } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { either, Reference } from "./Reference.ts";

class RateAsCustomer extends UiHttpApi.CommandService<RateAsCustomer>()("customer/RateAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "rate",
}) {}
class RateAsGuest extends UiHttpApi.CommandService<RateAsGuest>()("customer/RateAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "rate",
}) {}
const Rate = either(RateAsCustomer, RateAsGuest);

const Message = UiSchema.TaggedEnum({ Pressed: { rating: Rating }, Rated: {}, Failed: { failure: Failure } });

export const stars = [1, 2, 3, 4, 5];

export const Stars = Html.component({
  name: "Stars",
  props: Schema.Struct({ ticket: Reference, replyId: TicketReplyId, rating: Schema.NullOr(Rating) }),
  model: Schema.Struct({ submission: Submission }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ submission: idle }),
    update: {
      Pressed: ($, { rating }) => {
        const { replyId, ticket } = $.props;
        return $.set({ submission: pending }).run(
          Rate.make({
            key: ticket.key,
            args: { params: { number: ticket.number, replyId }, payload: { rating } },
          }).pipe(
            Command.match({
              onSuccess: () => Message.Rated(),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        );
      },
      Rated: () => ({ submission: idle }),
      Failed: (_, { failure }) => ({ submission: failed(failure) }),
    },
    view: (h, { submission }) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { rating } = h.props;
      return h.div.class("row small").children(
        h.span.class("faint").id(h.id("question")).children(texts.support.ticket.rate),
        h.div
          .class("stars")
          .attrs({ role: "group", "aria-labelledby": h.id("question") })
          .children(
            ...Array.map(stars, (count) =>
              // The stars up to the one chosen are full, and that one alone is pressed.
              IconButton(h, {
                icon: "star",
                ariaLabel: common.conversation.stars(words.format.number(count)),
                size: "small",
                filled: count <= (rating ?? 0),
                onPress: Message.Pressed({ rating: count }),
              })
                .key(`${count}`)
                .attr("aria-pressed", count === rating ? "true" : "false"),
            ),
          ),
        Outcome(h, words, submission),
      );
    },
  })
  .pipe(Component.provide([RateAsCustomer.layer, RateAsGuest.layer]));
