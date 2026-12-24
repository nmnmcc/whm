/** A customer who wants to have money on a bank account: where it is to go, and what staff do about it. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { PayoutBadge } from "#components/Status";
import { Words } from "#components/Words";
import { grouped } from "#domain/BankTransfers";
import { PayoutRequestId } from "#domain/Ids";
import { PayoutPayment, PayoutRefusal, stateOf } from "#domain/Payouts";

import { commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetPayoutRequest extends UiHttpApi.QueryService<GetPayoutRequest>()("staff/GetPayoutRequest", {
  ...queries,
  group: "staffBilling",
  endpoint: "payoutRequest",
}) {}
class PayRequest extends UiHttpApi.CommandService<PayRequest>()("staff/PayRequest", {
  ...commands,
  group: "staffBilling",
  endpoint: "payRequest",
}) {}
class DeclineRequest extends UiHttpApi.CommandService<DeclineRequest>()("staff/DeclineRequest", {
  ...commands,
  group: "staffBilling",
  endpoint: "declineRequest",
}) {}

const PaymentForm = Form.about("PayoutPaymentForm", PayoutRequestId, {
  input: PayoutPayment,
  command: PayRequest,
  args: (payload, id) => ({ params: { id }, payload }),
});
const RefusalForm = Form.about("PayoutRefusalForm", PayoutRequestId, {
  input: PayoutRefusal,
  command: DeclineRequest,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { PayoutRequest: address } = Router.navigable(StaffRoute);

export const PayoutRequest = Html.component({
  name: "PayoutRequest",
  props: Schema.Struct({ route: StaffRoute.subset(["PayoutRequest"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { request: { query: GetPayoutRequest, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document, vocabulary } = messages;
      const { billing, titles } = texts;
      const { money, payouts: own } = billing;
      const { params, search } = h.props.route;
      const back = StaffRoute.PayoutRequest.href({ params });

      const paying = () =>
        PaymentForm(h, {
          key: "pay",
          props: { subject: params.id, initial: { reference: "", paidOn: today } },
          onEmit: { Sent: () => Message.Finished() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("reference"), { label: document.reference }),
              fields.day(fields.cell("paidOn"), { label: money.paidOn }),
              fields.finish(own.pay, back),
            );
          },
        });
      const declining = () =>
        RefusalForm(h, {
          key: "decline",
          props: { subject: params.id, initial: { reason: "" } },
          onEmit: { Sent: () => Message.Finished() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("reason"), { label: own.reason, hint: own.reasonHint }),
              fields.finish(own.decline, back, "bad"),
            );
          },
        });

      return LoadedPage(h, words, h.queries.request, (request) => {
        const { account, closed, createdAt, customer, source } = request;
        const amount = format.money(request.amount);
        const mayAct = closed === null && visit.may("billing.change");
        const form = mayAct ? search.form : undefined;
        return Page(h, {
          props: { title: own.title(amount) },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: PayoutBadge(h, words, stateOf(request)),
                  actions: [
                    mayAct &&
                      LinkButton(h, {
                        label: own.pay,
                        look: "main",
                        href: StaffRoute.PayoutRequest.href({ params, search: { form: "pay" } }),
                      }),
                    mayAct &&
                      LinkButton(h, {
                        label: own.decline,
                        href: StaffRoute.PayoutRequest.href({ params, search: { form: "decline" } }),
                      }),
                  ],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [document.amount, amount],
                    [own.source, vocabulary.payoutSource[source]],
                    [own.asked, Moment(h, words, createdAt)],
                  ]),
                  aside: [CustomerBeside(h, { props: { customer } })],
                },
                h.section.class("stack").children(
                  h.h2(own.account),
                  Facts(h, [
                    [own.holder, Copyable(h, { key: "holder", props: { text: account.holder } })],
                    [
                      own.number,
                      Copyable(h, {
                        key: "number",
                        props: { text: grouped(account.number), copied: account.number },
                      }),
                    ],
                    ["BIC", account.bic === "" ? null : Copyable(h, { key: "bic", props: { text: account.bic } })],
                    [own.bank, account.bank],
                  ]),
                ),
                closed !== null &&
                  h.section.class("stack").children(
                    h.h2(vocabulary.payoutState[closed.outcome]),
                    Facts(h, [
                      [document.day, Moment(h, words, closed.at)],
                      [closed.outcome === "paid" ? document.reference : own.reason, closed.note],
                    ]),
                  ),
              ),
              Front(h, {
                props: {
                  name: "form",
                  title: form === undefined ? null : form === "pay" ? own.pay : own.decline,
                },
                slots: { form: form === undefined ? null : form === "pay" ? paying() : declining() },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetPayoutRequest.layer, PayRequest.layer, DeclineRequest.layer]));
