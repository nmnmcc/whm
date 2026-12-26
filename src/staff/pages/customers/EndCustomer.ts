/** Ends the account of a customer: what is still open in it, and on which days it closes and its data is erased. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Effect } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Day, Moment } from "#components/Show";
import { DisputeBadge, DomainBadge, InvoiceBadge, OrderBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerView } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { Closure, ClosureView } from "#domain/Closing";
import { Consequence } from "#domain/Consequences";
import { CustomerId } from "#domain/Ids";
import { EndCause } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { CustomerLink, DomainLink, InvoiceNumber, OrderLink, ServiceLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { mailTo } from "../sales/EndingService.ts";
import { GetCustomer } from "./Frame.ts";

class GetClosure extends UiHttpApi.QueryService<GetClosure>()("staff/GetClosure", {
  ...queries,
  group: "customers",
  endpoint: "closure",
}) {}
class ForeseeClosure extends UiHttpApi.QueryService<ForeseeClosure>()("staff/ForeseeClosure", {
  ...queries,
  group: "customers",
  endpoint: "foreseeClosure",
}) {}
class CloseCustomer extends UiHttpApi.CommandService<CloseCustomer>()("staff/CloseCustomer", {
  ...commands,
  group: "customers",
  endpoint: "close",
}) {}

const CloseForm = Form.about("CloseCustomerForm", CustomerId, {
  input: Closure,
  command: CloseCustomer,
  needs: "customers.close",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo: (id) => StaffRoute.Customer.href({ params: { id } }),
});

/** How long the data is kept after the account has closed, unless staff choose another day. */
const usualDays = 30;

const read = Schema.decodeUnknownOption(Closure);

/** How many of them would go on by themselves. */
const endlessOf = (all: ReadonlyArray<{ readonly isEnding: boolean }>) =>
  Array.countBy(all, ({ isEnding }) => !isEnding);

/** What comes of closing the account like this. */
const ClosureEffects = Html.component({
  name: "ClosureEffects",
  props: Schema.Struct({
    customer: CustomerView.mapFields(Struct.pick(["id", "email"])),
    left: ClosureView.mapFields(Struct.pick(["services", "domains", "members"])),
    closure: Closure,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeClosure,
      args: ({ props: { closure, customer } }) => ({ params: { id: customer.id }, payload: closure }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const own = texts.customers.closure;
      const { closure, customer, left } = h.props;
      const counted = (icon: Effect["icon"], name: string, many: number): ReadonlyArray<Effect> =>
        many === 0 ? [] : [{ icon, name, end: format.number(many) }];
      return h.div.attr("role", "status").children(
        Consequences(
          h,
          words,
          texts,
          // Who gets the mail tells more than how many go out.
          AsyncResult.map(
            h.queries.found,
            Array.filter((each) => !Consequence.guards.Mails(each)),
          ),
          [
            ...counted("server", own.ends, endlessOf(left.services)),
            ...counted("globe", own.lapses, endlessOf(left.domains)),
            ...counted("logout", own.signIns, left.members),
            ...(closure.isMailed ? [mailTo(words, texts.frame.consequences.mails, [customer.email])] : []),
            { icon: "invoice", name: own.kept, end: own.stays },
          ],
        ),
      );
    },
  })
  .pipe(Component.provide([ForeseeClosure.layer]));

export const EndCustomer = Html.component({
  name: "EndCustomer",
  props: Schema.Struct({ route: StaffRoute.subset(["EndCustomer"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    closure: { query: GetClosure, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { endCause } = messages.vocabulary;
      const { billing, customers, frame, sales, titles } = texts;
      const { closure: own, fields: labels, state } = customers;
      const { params } = h.props.route;
      const back = StaffRoute.Customer.href({ params });

      /** What has to come to its end, each with what brings it there. */
      const open = ({ domains, money, orders, services }: ClosureView) => {
        const rows = [
          ...Array.map(services, (service) => ({
            key: service.id,
            kind: titles.Service,
            item: ServiceLink(h, words, visit, service),
            state: ServiceBadge(h, words, service.status),
            until: service.until === null ? null : Day(h, words, service.until),
            next:
              visit.sees("Service") &&
              h.a
                .attr("href", StaffRoute.Service.href({ params: { id: service.id }, search: { form: "end" } }))
                .attr("aria-label", common.about(common.edit, serviceTitle(words, texts, service)))
                .children(common.edit),
          })),
          ...Array.map(domains, (domain) => ({
            key: domain.id,
            kind: titles.Domain,
            item: DomainLink(h, words, visit, domain),
            state: DomainBadge(h, words, domain.status),
            until: domain.until === null ? null : Day(h, words, domain.until),
            next:
              visit.sees("Domain") &&
              h.a
                .attr("href", StaffRoute.Domain.href({ params: { id: domain.id } }))
                .attr("aria-label", common.about(sales.domain.authCode, format.host(domain.name)))
                .children(sales.domain.authCode),
          })),
          ...Array.map(orders, (order) => ({
            key: order.id,
            kind: titles.Order,
            item: OrderLink(h, visit, order),
            state: OrderBadge(h, words, "pending"),
            until: null,
            next: null,
          })),
          ...Array.map(money?.invoices ?? [], ({ balance, dueOn, ...invoice }) => ({
            key: invoice.id,
            kind: titles.Invoice,
            item: h.div(
              InvoiceNumber(h, words, visit, invoice),
              h.div.class("faint small").children(format.money(balance)),
            ),
            state: InvoiceBadge(h, words, invoice.status),
            until: Day(h, words, dueOn),
            next: null,
          })),
          ...Array.map(money?.disputes ?? [], ({ amount, dueBy, id, state: standing }) => ({
            key: id,
            kind: titles.Dispute,
            item: format.money(amount),
            state: DisputeBadge(h, words, standing),
            until: dueBy === null ? null : Moment(h, words, dueBy),
            next:
              visit.sees("Dispute") &&
              h.a
                .attr("href", StaffRoute.Dispute.href({ params: { id } }))
                .attr("aria-label", common.about(frame.keys.open, titles.Dispute))
                .children(frame.keys.open),
          })),
          ...(money?.hasPayout === true
            ? [
                {
                  key: "payout",
                  kind: titles.PayoutRequest,
                  item: h.a.attr("href", StaffRoute.CustomerCredit.href({ params })).children(own.payout),
                  state: null,
                  until: null,
                  next: null,
                },
              ]
            : []),
        ];
        return Table(h, words, {
          rows,
          key: ({ key }) => key,
          empty: { text: own.none, add: null },
          columns: [
            { name: own.item, cell: ({ item }) => item },
            { name: own.kind, cell: ({ kind }) => kind },
            { name: sales.state, cell: ({ state: standing }) => standing },
            { name: own.until, cell: ({ until }) => until },
            { name: null, cell: ({ next }) => next },
          ],
        });
      };

      return LoadedPage(
        h,
        words,
        AsyncResult.all({ customer: h.queries.customer, left: h.queries.closure }),
        (found) => {
          const { customer, left } = found;
          const { firstDay } = left;
          const { closing, money, name } = customer;
          const mayErase = visit.may("customers.delete");
          const closesOn = closing === null ? firstDay : CalendarDate.max(closing.closesOn, firstDay);
          const initial = {
            cause: "wish" as const,
            erasesOn: mayErase ? CalendarDate.addDays(closesOn, usualDays) : null,
            isMailed: true,
            ...closing,
            closesOn,
          };
          return Page(h, {
            props: { title: `${titles.EndCustomer} · ${name}` },
            view: () =>
              h.article.class("stack stack-l").children(
                Head(h, { title: h.h1(titles.EndCustomer) }),
                Figures(h, [
                  [titles.Customer, CustomerLink(h, words, visit, customer)],
                  [labels.unpaid, money === undefined ? null : format.money(money.unpaid)],
                  [labels.credit, money === undefined ? null : format.money(money.credit)],
                  [titles.Services, format.number(left.services.length)],
                  [titles.Domains, format.number(left.domains.length)],
                  [titles.Disputes, left.money === undefined ? null : format.number(left.money.disputes.length)],
                  [titles.Tickets, left.tickets === undefined ? null : format.number(left.tickets)],
                ]),
                Beside(
                  h,
                  [
                    Part(
                      h,
                      { title: own.closing },
                      CloseForm(h, {
                        props: { subject: params.id, initial, success: own.saved },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          const asked = Option.getOrNull(read(form.whole.value));
                          return fields.form(
                            fields.day(fields.cell("closesOn"), {
                              label: own.closesOn,
                              hint: firstDay > words.today ? own.first(format.day(firstDay)) : undefined,
                            }),
                            mayErase && fields.optionalDay(fields.cell("erasesOn"), { label: own.erasesOn }),
                            fields.select(fields.cell("cause"), {
                              label: sales.service.ending.cause,
                              options: Array.map(EndCause.literals, (value) => ({ value, label: endCause[value] })),
                            }),
                            fields.checkbox(fields.cell("isMailed"), { label: billing.refunding.notify }),
                            asked !== null && ClosureEffects(h, { props: { customer, left, closure: asked } }),
                            fields.finish(state.close, back, "bad"),
                          );
                        },
                      }),
                    ),
                  ],
                  Part(h, { title: own.open }, open(left)),
                  Array.isReadonlyArrayNonEmpty(left.requests) &&
                    Part(
                      h,
                      { title: own.requests },
                      h.ul.class("stack").children(
                        ...Array.map(left.requests, ({ at, id, reason, service }) =>
                          h.li
                            .key(id)
                            .class("notice stack stack-s")
                            .children(
                              h.div
                                .class("row-apart")
                                .children(
                                  h.strong(serviceTitle(words, texts, service)),
                                  h.span.class("faint small").children(Moment(h, words, at)),
                                ),
                              h.p(reason),
                            ),
                        ),
                      ),
                    ),
                ),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, GetClosure.layer, CloseCustomer.layer]));
