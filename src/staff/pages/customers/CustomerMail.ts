/** A mail that a customer got. It can go to them once more, changed if staff want. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, EmailLogId } from "#domain/Ids";
import { Draft } from "#domain/Message";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailContent } from "../logs/MailParts.ts";
import { DraftFields, draftLayers } from "../setup/Drafts.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class GetMail extends UiHttpApi.QueryService<GetMail>()("staff/GetCustomerMail", {
  ...queries,
  group: "mailLog",
  endpoint: "getOfCustomer",
}) {}
class SendAgain extends UiHttpApi.CommandService<SendAgain>()("staff/SendMailAgain", {
  ...commands,
  group: "mailings",
  endpoint: "again",
}) {}

const AgainForm = Form.about("AgainForm", Schema.Struct({ customerId: CustomerId, id: EmailLogId }), {
  input: Draft,
  command: SendAgain,
  args: (payload, params) => ({ params, payload }),
  isOnceOnly: true,
});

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
      const { mails: own } = texts.logs;
      const { params, search } = h.props.route;
      const back = StaffRoute.CustomerMail.href({ params });
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerMails", () =>
        Loaded(h, words, h.queries.mail, (mail) =>
          search.form === "again"
            ? AgainForm(h, {
                props: {
                  subject: { customerId: params.id, id: mail.id },
                  success: own.sentAgain,
                  initial: { subject: mail.subject, body: mail.body },
                },
                onEmit: { Sent: () => Message.Sent() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  // The text needs room, and its preview stands beside it.
                  return fields.sections(
                    Facts(h, [[own.to, mail.recipient]]),
                    DraftFields(h, texts, fields, form.whole, { language: mail.language, purpose: "Customer" }),
                    h.div.class("form").children(fields.finish(own.again, back)),
                  );
                },
              })
            : h.section.class("stack").children(
                h.div.class("row-apart").children(
                  h.h2(mail.subject),
                  h.div.children(
                    Opening(h, {
                      props: {
                        label: own.again,
                        href: StaffRoute.CustomerMail.href({ params, search: { form: "again" } }),
                        icon: "send",
                        needs: "customers.change",
                      },
                    }),
                  ),
                ),
                MailContent(h, h.reads, mail),
              ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, GetMail.layer, SendAgain.layer, ...draftLayers]));
