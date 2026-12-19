import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailContent } from "../logs/MailParts.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class GetMail extends UiHttpApi.QueryService<GetMail>()("staff/GetCustomerMail", {
  ...queries,
  group: "mailLog",
  endpoint: "getOfCustomer",
}) {}

export const CustomerMail = Html.component({
  name: "CustomerMail",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerMail"]) }),
  model: Schema.Null,
  message: Schema.Never,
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
    update: ($) => $.model,
    view: (h) =>
      CustomerPage(h, h.reads, h.queries.customer, "CustomerMails", () =>
        Loaded(h, h.reads.words, h.queries.mail, (mail) =>
          h.section.class("stack").children(h.h2(mail.subject), MailContent(h, h.reads, mail)),
        ),
      ),
  })
  .pipe(Component.provide([GetCustomer.layer, GetMail.layer]));
