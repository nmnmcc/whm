/** A mail that a customer got. It can go once more to whoever of the account is to have it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailContent } from "../logs/MailParts.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { MailAgain } from "./MailAgain.ts";

class GetMail extends UiHttpApi.QueryService<GetMail>()("staff/GetCustomerMail", {
  ...queries,
  group: "mailLog",
  endpoint: "getOfCustomer",
}) {}

const Message = UiSchema.TaggedEnum({ Sent: {} });

const { CustomerMails: mails } = Router.navigable(StaffRoute);

export const CustomerMail = Html.component({
  name: "CustomerMail",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerMail"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: { id: props.route.params.id } }) },
    mail: {
      query: GetMail,
      args: ({ props }) => ({ params: { customerId: props.route.params.id, id: props.route.params.mail } }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      // The list has it as soon as it has gone.
      Sent: ($) => $.run(mails.push({ params: { id: $.props.route.params.id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { params, search } = h.props.route;
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerMails", () =>
        Loaded(h, words, h.queries.mail, (mail) => {
          const isRepeatable = Array.isReadonlyArrayNonEmpty(mail.languages);
          return h.section.class("stack").children(
            h.div.class("row-apart").children(
              h.h2(mail.subject),
              isRepeatable &&
                h.div.children(
                  Opening(h, {
                    props: {
                      label: texts.logs.mails.again,
                      href: StaffRoute.CustomerMail.href({ params, search: { do: "resend" } }),
                      icon: "send",
                      needs: "customers.change",
                    },
                  }),
                ),
            ),
            isRepeatable &&
              MailAgain(h, {
                props: {
                  customerId: params.id,
                  mail,
                  isOpen: search.do === "resend",
                  back: StaffRoute.CustomerMail.href({ params }),
                },
                onEmit: { Sent: () => Message.Sent() },
              }),
            MailContent(h, h.reads, mail),
          );
        }),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, GetMail.layer]));
