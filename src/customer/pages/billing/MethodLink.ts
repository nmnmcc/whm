/** Where somebody leaves a payment method for a customer, as staff have asked them for with a link, and what is charged to it. */
import { Array, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ProviderForm } from "#components/Element";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day } from "#components/Show";
import { InvoiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { GatewayName } from "#domain/Modules";
import { Element, Keeping } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetMethodRequest extends UiHttpApi.QueryService<GetMethodRequest>()("customer/GetMethodRequest", {
  ...queries,
  group: "methodLinks",
  endpoint: "view",
}) {}
class LeaveMethod extends UiHttpApi.CommandService<LeaveMethod>()("customer/LeaveMethod", {
  ...commands,
  group: "methodLinks",
  endpoint: "keep",
  invalidates: () => [],
}) {}

const LeaveForm = Form.about("LeaveMethodForm", Schema.String, {
  input: Schema.Struct({ gateway: GatewayName }),
  command: LeaveMethod,
  args: (payload, token) => ({ params: { token: Redacted.make(token) }, payload }),
});

const Message = UiSchema.TaggedEnum({ Begun: { keeping: Keeping } });

export const MethodLink = Html.component({
  name: "MethodLink",
  props: Schema.Struct({ route: CustomerRoute.subset(["MethodLink"]) }),
  /** The form of the provider in which the method is given, which only that provider can open. */
  model: Schema.Struct({ element: Schema.NullOr(Element) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    asked: {
      query: GetMethodRequest,
      args: ({ props }) => ({ params: { token: Redacted.make(props.route.params.token) } }),
    },
  },
})
  .make({
    init: () => ({ element: null }),
    update: {
      Begun: ($, { keeping }) =>
        Keeping.match(keeping, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: ({ element }) => ({ element }),
        }),
    },
    view: (h, { element }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, document } = words.messages;
      const { payMethods: shared } = common;
      const { payMethods: own, share } = texts.billing;
      const { params, search } = h.props.route;
      const payee = [share.payee, visit.site.companyName] as const;

      return LoadedPage(h, words, h.queries.asked, (asked) =>
        Page(h, {
          props: { title: texts.titles.MethodLink, isPrivate: true },
          view: (page) => {
            const title = page.title(h.h1);
            if (asked._tag === "Over") {
              return h.section
                .class("stack stack-l")
                .children(title, h.p.class("notice").children(share.over), Figures(h, [payee]));
            }
            if (asked._tag === "Kept") {
              return h.section.class("stack stack-l").children(
                title,
                h.p.class("notice notice-good").attr("role", "status").children(own.left),
                Figures(h, [[share.customer, asked.customer], payee]),
                Array.isReadonlyArrayNonEmpty(asked.invoices) &&
                  Part(
                    h,
                    { title: texts.titles.Invoices },
                    Table(h, words, {
                      rows: asked.invoices,
                      key: ({ number }) => number,
                      empty: { add: null },
                      columns: [
                        { name: texts.billing.invoices.invoice, cell: ({ number }) => number },
                        {
                          name: shared.state,
                          cell: ({ isPaid }) => InvoiceBadge(h, words, isPaid ? "paid" : "unpaid"),
                        },
                      ],
                    }),
                  ),
              );
            }
            const { customer, gateways, invoices, isAutomatic, total, until } = asked;
            const [first] = gateways;
            return Detail(
              h,
              {
                title,
                notices: [
                  search.kept === "kept" && h.p.class("notice notice-good").attr("role", "status").children(own.left),
                  search.kept === "pending" && h.p.class("notice").attr("role", "status").children(shared.pending),
                  search.kept === "failed" &&
                    h.p.class("notice notice-bad").attr("role", "alert").children(shared.failed),
                ],
                figures: Figures(h, [
                  [share.customer, customer],
                  payee,
                  [document.validUntil, Day(h, words, until)],
                  [own.automatic, isAutomatic ? common.yes : common.no],
                ]),
                aside: [
                  Array.isReadonlyArrayNonEmpty(invoices) &&
                    Part(
                      h,
                      { title: own.chargedNow },
                      Table(h, words, {
                        rows: invoices,
                        key: ({ number }) => number,
                        empty: { add: null },
                        columns: [
                          { name: texts.billing.invoices.invoice, cell: ({ number }) => number },
                          { name: document.balance, cell: ({ balance }) => format.money(balance), isNumber: true },
                        ],
                        sums: [{ label: document.balance, value: format.money(total), isTotal: true }],
                      }),
                    ),
                ],
              },
              // Whoever has left one, or waits for their bank, shall not leave a second one.
              first !== undefined &&
                (search.kept === undefined || search.kept === "failed") &&
                h.div.class("card").children(
                  element === null
                    ? LeaveForm(h, {
                        props: { subject: params.token, initial: { gateway: first }, success: null },
                        onEmit: { Sent: ({ result }) => Message.Begun({ keeping: result }) },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(
                            gateways.length > 1 &&
                              fields.radios(fields.cell("gateway"), {
                                label: shared.way,
                                options: Array.map(gateways, (value) => ({
                                  value,
                                  label: moduleName(value, words.naming),
                                })),
                              }),
                            fields.submit(words.messages.invoice.onward),
                          );
                        },
                      })
                    : ProviderForm(h, { props: { element, label: shared.keep } }),
                ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetMethodRequest.layer, LeaveMethod.layer]));
