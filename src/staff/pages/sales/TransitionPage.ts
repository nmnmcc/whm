/** A change or cancellation beside the list of them: what it is about, why, what ends with it, and how it is taken back. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Figures, Head, Part } from "#components/Record";
import { Day, Facts, Moment } from "#components/Show";
import { Rows } from "#components/Table";
import { Words, type Wording } from "#components/Words";
import { CustomerId, TransitionId } from "#domain/Ids";
import { Ending, type ServicePlan, Transition } from "#domain/Transitions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { CustomerLink, DomainLink, InvoiceLink, ServiceLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCustomer } from "../customers/Frame.ts";
import { GetTotals } from "../customers/Totals.ts";
import { optionTexts } from "./Differences.ts";
import { Recurring } from "./Recurring.ts";
import { DismissButton, KeepButton } from "./TakingBack.ts";
import { TransitionBadge, transitionTitle } from "./Transitions.ts";

class GetTransition extends UiHttpApi.QueryService<GetTransition>()("staff/GetTransition", {
  ...queries,
  group: "staffServices",
  endpoint: "transition",
}) {}
class ListTheirDisputes extends UiHttpApi.QueryService<ListTheirDisputes>()("staff/ListTheirDisputes", {
  ...queries,
  group: "staffBilling",
  endpoint: "disputes",
}) {}

/** What one has to know of the customer before anything is done about it: for how long they are one, and what they owe. */
const Standing = Html.component({
  name: "Standing",
  props: Schema.Struct({ id: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: {
      query: GetCustomer,
      args: ({ props: { id }, reads: { visit } }) => (visit.sees("Customer") ? { params: { id } } : undefined),
    },
    totals: {
      query: GetTotals,
      args: ({ props: { id }, reads: { visit } }) => (visit.sees("Customer") ? { params: { id } } : undefined),
    },
    disputes: {
      query: ListTheirDisputes,
      args: ({ props: { id }, reads: { visit } }) =>
        visit.sees("Disputes") ? { query: { customerId: id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { billing, customers, titles } = texts;
      const customer = Option.getOrNull(AsyncResult.value(h.queries.customer));
      const totals = Option.getOrNull(AsyncResult.value(h.queries.totals));
      const disputes = Option.match(AsyncResult.value(h.queries.disputes), {
        onNone: () => [],
        onSome: ({ entries }) => Array.filter(entries, ({ state }) => state === "answer" || state === "waits"),
      });
      if (customer === null || totals === null) return h.span.attr("hidden", "");
      return Part(
        h,
        { title: titles.Customer },
        Facts(h, [
          [customers.fields.since, Day(h, words, words.format.dayOf(customer.createdAt))],
          [customers.totals.received, totals.money === undefined ? null : words.format.money(totals.money.received)],
          [customers.fields.unpaid, customer.money === undefined ? null : words.format.money(customer.money.unpaid)],
          [
            titles.Disputes,
            Array.isReadonlyArrayEmpty(disputes)
              ? null
              : h.div(
                  ...Array.map(disputes, ({ amount, dueBy, id, reference }) =>
                    h.div
                      .key(id)
                      .children(
                        h.a
                          .attr("href", StaffRoute.Dispute.href({ params: { id } }))
                          .children(billing.disputes.title(reference)),
                        " · ",
                        words.format.money(amount),
                        dueBy !== null && [" · ", billing.disputes.until(words.format.instant(dueBy))],
                      ),
                  ),
                ),
          ],
        ]),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, GetTotals.layer, ListTheirDisputes.layer]));

/** What a service had and what it gets, part by part. */
const Comparison = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, from: ServicePlan, to: ServicePlan) => {
  const { format, messages, translate } = words;
  const { change } = messages.common;
  const { changes } = messages.registry.contacts;
  const row = (name: string, valueOf: (plan: ServicePlan) => string | null) => ({
    name,
    before: valueOf(from),
    after: valueOf(to),
  });
  const names = Array.dedupe(
    Array.map([...optionTexts(words, from), ...optionTexts(words, to)], (option) => option.name),
  );
  const rows: Array.NonEmptyReadonlyArray<ReturnType<typeof row>> = [
    row(change.plan, ({ product, quantity }) => counted(words, translate(product), quantity)),
    row(change.cycle, ({ cycle }) => messages.vocabulary.cycle[cycle]),
    row(texts.sales.price, ({ recurring }) => format.money(recurring)),
    ...Array.map(names, (name) =>
      row(name, (plan) =>
        Option.getOrNull(
          Option.map(
            Array.findFirst(optionTexts(words, plan), (option) => option.name === name),
            ({ value }) => value,
          ),
        ),
      ),
    ),
  ];
  return Rows(h, words, {
    rows,
    key: ({ name }) => name,
    columns: [
      { name: changes.field, cell: ({ name }) => name },
      { name: changes.before, cell: ({ before }) => before },
      { name: changes.after, cell: ({ after, before }) => (after === before ? after : h.strong(after ?? "–")) },
    ],
  });
};

export const TransitionPage = Html.component({
  name: "TransitionPage",
  props: Schema.Struct({ id: TransitionId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { transition: { query: GetTransition, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const { sales, titles } = texts;
      const { service: ofService, transitions: own } = sales;
      const mayChange = visit.may("services.change");

      const endingRow = (ending: Ending) =>
        Ending.match(ending, {
          Account: ({ diskMegabytes, domain, on }) => ({
            key: "account",
            what: domain === null ? titles.Service : format.host(domain),
            contents:
              diskMegabytes === null
                ? ofService.ending.deletion
                : ofService.ending.deletionOf(format.fileSize(diskMegabytes * 2 ** 20)),
            on,
          }),
          Addon: ({ cycle, on, recurring, service }) => ({
            key: service.id,
            what: ServiceLink(h, words, visit, { ...service, domain: null }),
            contents: messages.common.about(vocabulary.cycle[cycle], format.money(recurring)),
            on,
          }),
          Domain: ({ id, name, on }) => ({
            key: id,
            what: DomainLink(h, words, visit, { id, name }),
            contents: own.expires,
            on,
          }),
        });

      return Loaded(h, words, h.queries.transition, (transition) => {
        const { askedBy, createdAt, customer, day, endings, invoice, isRevocable, service, state, what } = transition;
        const ends = Array.map(endings, endingRow);
        const plan = Transition.match(what, { Change: ({ to }) => to, Cancellation: (ending) => ending.plan });
        const actions = Transition.match(what, {
          Change: () => [
            mayChange &&
              state === "scheduled" &&
              isRevocable &&
              LinkButton(h, {
                label: messages.common.edit,
                href: StaffRoute.ServiceChange.href({ params: { id: service.id } }),
              }),
            mayChange &&
              isRevocable &&
              KeepButton(h, {
                props: { subject: service.id, label: sales.change.keep, success: sales.change.withdrawn },
              }),
          ],
          Cancellation: () => [
            mayChange &&
              isRevocable &&
              LinkButton(h, {
                label: ofService.changeEnd,
                href: StaffRoute.Service.href({ params: { id: service.id }, search: { form: "end" } }),
              }),
            mayChange &&
              isRevocable &&
              DismissButton(h, {
                props: {
                  subject: service.id,
                  label: ofService.dismiss,
                  doubt: {
                    question: ofService.dismissQuestion(serviceTitle(words, texts, service)),
                    consequence: ofService.dismissConsequence,
                  },
                },
              }),
          ],
        });
        return h.article.class("stack stack-l").children(
          Head(h, {
            title: h.h2(transitionTitle(words, texts, transition)),
            state: TransitionBadge(h, texts, state),
            actions: [...actions],
          }),
          Figures(h, [
            [titles.Customer, CustomerLink(h, words, visit, customer)],
            [titles.Service, ServiceLink(h, words, visit, service)],
            [
              own.asked,
              h.div(
                Moment(h, words, createdAt),
                h.div.class("faint small").children(askedBy === "admin" ? own.staff : vocabulary.actorKind[askedBy]),
              ),
            ],
            [
              what._tag === "Change" ? sales.change.starts : own.end,
              day === null
                ? null
                : // What is lost with a service is what one has to see.
                  h.span
                    .class(what._tag === "Cancellation" && state === "scheduled" && "late")
                    .children(Day(h, words, day)),
            ],
            [sales.price, Recurring(h, words, plan.recurring, vocabulary.cycle[plan.cycle])],
          ]),
          ...Transition.match(what, {
            Change: ({ from, to }) => [
              Part(h, { title: own.kinds.change }, Comparison(h, words, texts, from, to)),
              Part(
                h,
                { title: texts.frame.areas.billing },
                Facts(h, [
                  [titles.Invoice, invoice === null ? null : InvoiceLink(h, words, visit, invoice)],
                  [sales.change.difference, transition.due === null ? null : format.money(transition.due)],
                  [own.monthly, format.moneyChange(transition.monthly)],
                ]),
              ),
            ],
            Cancellation: ({ cause, reason }) => [
              Part(
                h,
                { title: own.reason(vocabulary.endCause[cause]) },
                reason === "" ? h.p.class("faint").children(own.noReason) : h.p.class("written").children(reason),
              ),
              Array.isReadonlyArrayNonEmpty(ends) &&
                Part(
                  h,
                  { title: own.endsToo },
                  Rows(h, words, {
                    rows: ends,
                    key: ({ key }) => key,
                    columns: [
                      { name: sales.change.item, cell: (row) => row.what },
                      { name: own.contents, cell: ({ contents }) => contents },
                      { name: messages.document.day, isNumber: true, cell: ({ on }) => Day(h, words, on) },
                    ],
                  }),
                ),
            ],
          }),
          Standing(h, { props: { id: customer.id } }),
        );
      });
    },
  })
  .pipe(Component.provide(GetTransition.layer));
