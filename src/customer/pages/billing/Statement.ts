/** The statement of the account for some days: what was owed, what changed it, and what is owed now. */
import { Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { Filter, FilterSpan } from "#components/Filter";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { StatementTable } from "#components/Statement";
import { Words } from "#components/Words";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceViews } from "./InvoiceViews.ts";
import { SendingForm } from "./SendingForm.ts";

class GetStatement extends UiHttpApi.QueryService<GetStatement>()("customer/GetStatement", {
  ...queries,
  group: "statements",
  endpoint: "get",
}) {}
class GetSending extends UiHttpApi.QueryService<GetSending>()("customer/GetStatementSending", {
  ...queries,
  group: "statements",
  endpoint: "sending",
}) {}

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Statement: address } = Router.navigable(CustomerRoute);

export const Statement = Html.component({
  name: "Statement",
  props: Schema.Struct({ route: CustomerRoute.subset(["Statement"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    statement: {
      query: GetStatement,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["form"]) }),
    },
    sending: { query: GetSending, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) =>
        $.run(address.replace({ search: Struct.omit($.props.route.search, ["form"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { form, ...span } = h.props.route.search;
      const { sending: own } = texts.billing;
      const sending = Option.getOrNull(AsyncResult.value(h.queries.sending));
      const nextOn = sending?.nextOn ?? null;
      return Page(h, {
        props: { title: texts.titles.Statement, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              about: nextOn === null ? null : own.next(words.format.day(nextOn)),
              actions: [
                DownloadButton(h, visit.site, { label: "PDF", path: addresses.statements.document({ query: span }) }),
                DownloadButton(h, visit.site, { label: "CSV", path: addresses.statements.file({ query: span }) }),
                LinkButton(h, {
                  label: own.title,
                  icon: "mail",
                  href: CustomerRoute.Statement.href({ search: { ...span, form: "sending" } }),
                }),
              ],
            }),
            Front(h, {
              props: { title: sending !== null && form === "sending" ? own.title : null, name: "form" },
              slots: {
                form:
                  sending !== null &&
                  SendingForm(h, {
                    props: { every: sending.every, back: CustomerRoute.Statement.href({ search: span }) },
                    onEmit: { Saved: () => Message.Saved() },
                  }),
              },
            }),
            InvoiceViews(h, texts, "Statement"),
            Filter(
              h,
              FilterSpan({
                label: words.messages.statement.period,
                from: { name: "from", value: span.from },
                until: { name: "until", value: span.until },
                none: "twelve_months",
              }),
            ),
            Loaded(h, words, h.queries.statement, (statement) =>
              StatementTable(h, words, statement, (id) => CustomerRoute.Invoice.href({ params: { id } })),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetStatement.layer, GetSending.layer]));
