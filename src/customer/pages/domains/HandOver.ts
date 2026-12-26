/** Hands a domain over to another customer: to which address, and the way back until somebody there has accepted. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { Words } from "#components/Words";
import { DomainOffer, DomainOfferInput, offeredFor } from "#domain/DomainOffers";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { Visit } from "../../Visit.ts";

const group = "domains";

class OfferDomain extends UiHttpApi.CommandService<OfferDomain>()("customer/OfferDomain", {
  ...commands,
  group,
  endpoint: "offer",
}) {}
class WithdrawDomain extends UiHttpApi.CommandService<WithdrawDomain>()("customer/WithdrawDomain", {
  ...commands,
  group,
  endpoint: "withdrawOffer",
}) {}

const OfferForm = Form.about("OfferDomainForm", DomainId, {
  input: DomainOfferInput,
  command: OfferDomain,
  args: (payload, id) => ({ params: { id }, payload }),
});
const WithdrawButton = Action.make("WithdrawDomainButton", DomainId, {
  command: WithdrawDomain,
  args: (id) => ({ params: { id } }),
});

export const HandOver = Html.component({
  name: "HandOver",
  props: Schema.Struct({ id: DomainId, offer: Schema.NullOr(DomainOffer) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { handover: own } = texts.domains.transfer;
      const { id, offer } = h.props;
      if (offer !== null) {
        return Part(
          h,
          { title: own.title },
          Facts(h, [
            [own.email, offer.email],
            [own.until, Day(h, words, offer.until)],
          ]),
          h.div.children(WithdrawButton(h, { props: { subject: id, label: own.withdraw } })),
        );
      }
      // Until their own address is confirmed, nobody can have mails sent from here.
      if (hasUnconfirmedAddress(visit)) return h.div.class("as-is");
      return Part(
        h,
        { title: own.title },
        OfferForm(h, {
          props: { subject: id, initial: { email: "" } },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("email"), {
                label: own.email,
                hint: own.hint(words.format.number(offeredFor)),
                type: "email",
              }),
              fields.submit(own.send, "side"),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([OfferDomain.layer, WithdrawDomain.layer]));
