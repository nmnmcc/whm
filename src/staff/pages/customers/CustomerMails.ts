/** The mails that went to a customer and to the contacts of the account. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Empty, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Days, LogLine } from "../logs/Log.ts";
import { mailLine } from "../logs/MailParts.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { ListCustomerMails } from "./Records.ts";

export const CustomerMails = Html.component({
  name: "CustomerMails",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerMails"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    mails: {
      query: ListCustomerMails,
      args: ({ props: { route } }) => ({ params: { customerId: route.params.id }, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerMails", ({ id }) =>
        h.div.class("stack").children(
          h.div.class("row-apart").children(
            h.p(texts.logs.mails.intro),
            h.a
              .class("button")
              .attr("href", StaffRoute.Mailings.href({ search: { customer: id } }))
              .children(texts.customers.customer.write),
          ),
          Loaded(h, words, h.queries.mails, (mails) =>
            h.div.class("stack").children(
              Array.isReadonlyArrayNonEmpty(mails.entries)
                ? Days(h, h.reads, mails.entries, (mail) =>
                    LogLine(h, words, {
                      ...mailLine(texts, mail),
                      href: StaffRoute.CustomerMail.href({ params: { id, mail: mail.id } }),
                    }),
                  )
                : Empty(h, { icon: "mail", text: words.messages.common.nothing }),
              Pager(h, words, h.props.route.search.before, nextOf(mails), (search) =>
                StaffRoute.CustomerMails.href({ params: { id }, search }),
              ),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListCustomerMails.layer]));
