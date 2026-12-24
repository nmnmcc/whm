/** Whoever has opened a ticket without an account and lost its link gets another one by mail. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { GuestLinksInput, TicketNumber } from "#domain/Support";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class SendTicketLinks extends UiHttpApi.CommandService<SendTicketLinks>()("customer/SendTicketLinks", {
  ...commands,
  group: "guestTickets",
  endpoint: "sendLinks",
}) {}

const LinksForm = Form.make("LinksForm", {
  input: GuestLinksInput,
  command: SendTicketLinks,
  args: (payload) => ({ payload }),
  isFleeting: true,
});

export const LostTicket = Html.component({
  name: "LostTicket",
  props: Schema.Struct({ number: TicketNumber }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, entrance } = words.messages;
      const { lost: own } = texts.support;
      const { number } = h.props;
      const next = CustomerRoute.Ticket.href({ params: { number } });
      return Page(h, {
        props: { title: own.title },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            LinksForm(h, {
              props: { success: null, subject: null, initial: { email: "", number } },
              view: (form) => {
                // It stays, as people read it again while they wait for the mail.
                if (form.submission._tag === "Done") {
                  return h.p.class("notice notice-good").attr("role", "status").children(own.sent);
                }
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.text(fields.cell("email"), {
                    label: entrance.signIn.email,
                    type: "email",
                    autocomplete: "email",
                  }),
                  fields.optionalText(fields.cell("number"), { label: own.number }),
                  fields.submit(own.send),
                );
              },
            }),
            LinkButton(h, { label: common.signIn, href: CustomerRoute.SignIn.href({ search: { next } }) }),
          ),
      });
    },
  })
  .pipe(Component.provide(SendTicketLinks.layer));
