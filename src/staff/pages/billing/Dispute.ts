/** A disputed payment: where it stands, what was answered, and what staff can still do. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures } from "#components/Record";
import { Facts, Moment, Status } from "#components/Show";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { Evidence } from "#domain/Disputes";
import { DisputeId } from "#domain/Ids";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { lookOf } from "./Disputes.ts";

class GetDispute extends UiHttpApi.QueryService<GetDispute>()("staff/GetDispute", {
  ...queries,
  group: "staffBilling",
  endpoint: "dispute",
}) {}
class AnswerDispute extends UiHttpApi.CommandService<AnswerDispute>()("staff/AnswerDispute", {
  ...commands,
  group: "staffBilling",
  endpoint: "answerDispute",
}) {}
class AcceptDispute extends UiHttpApi.CommandService<AcceptDispute>()("staff/AcceptDispute", {
  ...commands,
  group: "staffBilling",
  endpoint: "acceptDispute",
}) {}

const AnswerForm = Form.about("DisputeAnswerForm", DisputeId, {
  input: Schema.Struct({ ...Evidence.fields, submit: Schema.Boolean }),
  command: AnswerDispute,
  needs: "billing.disputes.answer",
  args: ({ submit, ...evidence }, id) => ({ params: { id }, payload: { evidence, submit } }),
});
const AcceptButton = Action.make("AcceptDisputeButton", DisputeId, {
  command: AcceptDispute,
  needs: "billing.disputes.close",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Dispute: address } = Router.navigable(StaffRoute);

/** The evidence in the order in which a bank reads it. */
const order = [
  "productDescription",
  "serviceDate",
  "accessActivityLog",
  "customerName",
  "customerEmailAddress",
  "billingAddress",
  "cancellationPolicyDisclosure",
  "refundPolicyDisclosure",
  "uncategorizedText",
] as const satisfies ReadonlyArray<keyof Evidence>;

/** What is written in one line. The others are text of several lines. */
const isShort = (key: keyof Evidence) =>
  key === "customerName" || key === "customerEmailAddress" || key === "serviceDate";

export const Dispute = Html.component({
  name: "Dispute",
  props: Schema.Struct({ route: StaffRoute.subset(["Dispute"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { dispute: { query: GetDispute, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { billing, titles } = texts;
      const own = billing.disputes;
      const { params, search } = h.props.route;
      const back = StaffRoute.Dispute.href({ params });

      return LoadedPage(h, words, h.queries.dispute, (dispute) => {
        const { amount, customer, evidence, gateway, id, invoices, payment, reference, state } = dispute;
        const canAnswer = dispute.isAnsweredHere && state === "answer" && dispute.submittedAt === null;
        const mayAnswer = canAnswer && visit.may("billing.disputes.answer");
        const mayAccept = dispute.isAnsweredHere && state === "answer" && visit.may("billing.disputes.close");

        const answering = () =>
          AnswerForm(h, {
            props: { subject: id, initial: { ...evidence, submit: false } },
            onEmit: { Sent: () => Message.Finished() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.p(own.answerHint),
                ...Array.map(order, (key) =>
                  isShort(key)
                    ? fields.text(fields.cell(key), own.evidence[key])
                    : fields.area(fields.cell(key), { ...own.evidence[key], rows: 4 }),
                ),
                fields.checkbox(fields.cell("submit"), { label: own.submit, hint: own.submitHint }),
                fields.finish(common.save, back),
              );
            },
          });

        const written = Array.filter(order, (key) => evidence[key] !== "");

        return Page(h, {
          props: { title: own.title(reference) },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: Status(h, lookOf[state], vocabulary.disputeState[state]),
                  actions: [
                    mayAnswer &&
                      LinkButton(h, {
                        label: own.answer,
                        href: StaffRoute.Dispute.href({ params, search: { form: "answer" } }),
                        look: "main",
                      }),
                    dispute.link !== null &&
                      state !== "won" &&
                      state !== "lost" &&
                      LinkButton(h, { label: own.atProvider, href: dispute.link, icon: "external" }),
                    mayAccept &&
                      AcceptButton(h, {
                        props: {
                          subject: id,
                          label: own.accept,
                          look: "bad",
                          doubt: {
                            question: own.acceptQuestion(format.money(amount)),
                            consequence: own.acceptConsequence,
                          },
                        },
                      }),
                  ],
                  notices: [
                    state === "lost" &&
                      h.p
                        .class("notice")
                        .children(dispute.isTakenBack || payment.isStruck ? own.takenBack : own.notTakenBack),
                  ],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [document.amount, format.money(amount)],
                    [
                      own.payment,
                      h.a
                        .attr("href", StaffRoute.Transaction.href({ params: { id: payment.id } }))
                        .children(payment.reference),
                    ],
                    [billing.money.processor, moduleName(gateway, words.naming)],
                    [own.dueBy, dispute.dueBy === null ? null : Moment(h, words, dispute.dueBy)],
                  ]),
                  timeline: Timeline(h, words, null, [
                    [own.opened, format.dayOf(dispute.createdAt)],
                    [own.submitted, dispute.submittedAt === null ? null : format.dayOf(dispute.submittedAt)],
                    [own.dueBy, dispute.dueBy === null ? null : format.dayOf(dispute.dueBy)],
                  ]),
                  aside: [CustomerBeside(h, { props: { customer } })],
                },
                Facts(h, [
                  [document.reference, reference],
                  [own.reason, dispute.reason],
                  [
                    titles.Invoices,
                    Array.isReadonlyArrayNonEmpty(invoices)
                      ? h.div(...Array.map(invoices, (invoice) => h.div(InvoiceLink(h, words, visit, invoice))))
                      : null,
                  ],
                ]),
                dispute.isAnsweredHere &&
                  Array.isReadonlyArrayNonEmpty(written) &&
                  dispute.submittedAt !== null &&
                  h.section.class("stack").children(
                    h.h2(own.evidenceTitle),
                    Facts(
                      h,
                      Array.map(written, (key) => [
                        own.evidence[key].label,
                        h.div.class("written").children(evidence[key]),
                      ]),
                    ),
                  ),
              ),
              Front(h, {
                props: { name: "form", title: search.form === "answer" && mayAnswer ? own.answer : null },
                slots: { form: search.form === "answer" && mayAnswer ? answering() : null },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetDispute.layer, AnswerDispute.layer, AcceptDispute.layer]));
