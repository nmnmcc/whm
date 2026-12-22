/** Everything one needs to know when a customer is on the phone, with the ways to more of it. */
import { Array, Option, pipe, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Brief } from "#components/Brief";
import { keptFactsWith } from "#components/CustomFields";
import { peppolIdText } from "#components/Electronic";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import * as Revealed from "#components/Revealed";
import { Facts, Moment } from "#components/Show";
import { DomainBadge, OrderBadge, QuoteBadge, ServiceBadge, TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { FieldKey } from "#domain/CustomFields";
import { CustomerId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { DomainLink, GroupTag, InvoiceLink, OrderLink, ServiceLink, UserLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Tile } from "../../Tile.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "../billing/BillableFields.ts";
import { DueInvoices } from "../billing/DueInvoices.ts";
import { activityText } from "../logs/ActivityText.ts";
import { ProjectsOf } from "../projects/ProjectsOf.ts";
import { Endings } from "./Endings.ts";
import { type Customer as Found, CustomerPage, GetCustomer } from "./Frame.ts";
import { ListGroups } from "./Groups.ts";
import * as Records from "./Records.ts";
import { Standing } from "./Standing.ts";
import { TaxIdBadge } from "./TaxIdBadge.ts";
import { Totals } from "./Totals.ts";

class Act extends UiHttpApi.CommandService<Act>()("staff/ActForCustomer", {
  ...commands,
  invalidates: () => [],
  group: "customers",
  endpoint: "act",
}) {}

const ActButton = Action.make("ActButton", CustomerId, {
  command: Act,
  needs: "customers.act",
  args: (id) => ({ params: { id } }),
});

class ShowPassword extends UiHttpApi.CommandService<ShowPassword>()("staff/ShowCustomerPassword", {
  ...commands,
  invalidates: () => [],
  group: "customers",
  endpoint: "showPassword",
}) {}

const FieldPassword = Revealed.make("CustomerFieldPassword", Schema.Struct({ id: CustomerId, key: FieldKey }), {
  command: ShowPassword,
  needs: "customers.access",
  args: (params) => ({ params }),
  secretOf: ({ password }) => password,
});

const Message = UiSchema.TaggedEnum({ Acting: {} });

export const Customer = Html.component({
  name: "Customer",
  props: Schema.Struct({ route: StaffRoute.subset(["Customer"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    groups: { query: ListGroups, args: () => ({}) },
    services: {
      query: Records.ListCustomerServices,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Services") ? { query: { customerId: route.params.id } } : undefined,
    },
    domains: {
      query: Records.ListCustomerDomains,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Domains") ? { query: { customerId: route.params.id } } : undefined,
    },
    invoices: {
      query: Records.ListCustomerInvoices,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Invoices") ? { query: { customerId: route.params.id } } : undefined,
    },
    billables: {
      query: Records.ListCustomerBillables,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Billables") ? { query: { customerId: route.params.id } } : undefined,
    },
    quotes: {
      query: Records.ListCustomerQuotes,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Quotes") ? { query: { customerId: route.params.id } } : undefined,
    },
    orders: {
      query: Records.ListCustomerOrders,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Orders") ? { query: { customerId: route.params.id } } : undefined,
    },
    tickets: {
      query: Records.ListCustomerTickets,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Tickets") ? { query: { customerId: route.params.id } } : undefined,
    },
    mails: {
      query: Records.ListCustomerMails,
      args: ({ props }) => ({ params: { customerId: props.route.params.id }, query: {} }),
    },
    activities: {
      query: Records.ListCustomerActivities,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Activities") ? { query: { customerId: route.params.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Acting: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { credit, customer: own, erase, fields: labels, merge } = texts.customers;
      const { billing, titles } = texts;
      const { activities, billables, customer, domains, groups, invoices, mails, orders, quotes, services, tickets } =
        h.queries;
      const { params, search } = h.props.route;
      const ofCustomer = { customerId: params.id };

      const faint = (text: string) => h.div.class("faint small").children(text);

      const button = (tag: StaffRoute["_tag"], label: string, href: string) =>
        visit.sees(tag) && h.a.key(label).class("button").attr("href", href).children(label);

      const actions = h.div.class("row").children(
        ActButton(h, {
          props: { subject: params.id, label: own.act },
          onEmit: { Done: () => Message.Acting() },
        }),
        button("NewOrder", titles.NewOrder, StaffRoute.NewOrder.href({ params })),
        button("NewService", titles.NewService, StaffRoute.NewService.href({ params })),
        button("NewDomain", titles.NewDomain, StaffRoute.NewDomain.href({ params })),
        button("NewInvoice", titles.NewInvoice, StaffRoute.NewInvoice.href({ search: { customer: params.id } })),
        button("NewBillable", titles.NewBillable, StaffRoute.NewBillable.href({ params })),
        button(
          "NewTransaction",
          titles.NewTransaction,
          StaffRoute.NewTransaction.href({ search: { customer: params.id } }),
        ),
        button("Renewals", titles.Renewals, StaffRoute.Renewals.href({ params })),
        visit.may("billing.change") &&
          h.a
            .class("button")
            .attr("href", StaffRoute.Customer.href({ params, search: { form: "due" } }))
            .children(billing.ahead.due),
        visit.may("billing.change") &&
          button("CustomerCredit", credit.invoice, StaffRoute.CustomerCredit.href({ params, search: { form: "new" } })),
        button("NewTicket", titles.NewTicket, StaffRoute.NewTicket.href({ search: { customer: params.id } })),
        button("NewQuote", titles.NewQuote, StaffRoute.NewQuote.href({ search: { customer: params.id } })),
        button("Mailings", own.write, StaffRoute.Mailings.href({ search: { customer: params.id } })),
      );

      const money = ({ credit: held, unpaid }: Found) =>
        h.ul.class("tiles").children(
          h.li(
            Tile(h, {
              label: labels.unpaid,
              value: format.money(unpaid),
              isWaiting: unpaid.amount > 0,
              href: visit.sees("Invoices")
                ? StaffRoute.Invoices.href({ search: { ...ofCustomer, status: "unpaid" } })
                : undefined,
            }),
          ),
          h.li(
            Tile(h, {
              label: labels.credit,
              value: format.money(held),
              href: visit.sees("CustomerCredit") ? StaffRoute.CustomerCredit.href({ params }) : undefined,
            }),
          ),
        );

      const about = (found: Found) => {
        const { address, company, email, groupId, language, owner, phone, postal, receiving, taxId, taxIdState } =
          found;
        const { einvoice } = messages.common;
        const exempt = Array.filter(
          [
            found.taxExempt && labels.taxExempt,
            found.lateFeeExempt && labels.lateFeeExempt,
            found.overdueExempt && labels.overdueExempt,
            found.separateInvoices && labels.separateInvoices,
            found.separateLines && labels.separateLines,
            found.noticeExempt && labels.noticeExempt,
            found.chargeExempt && labels.chargeExempt,
            found.staysActive && labels.staysActive,
          ],
          Predicate.isString,
        );
        const group = pipe(
          AsyncResult.value(groups),
          Option.flatMap(Array.findFirst(({ id }) => id === groupId)),
          Option.match({ onNone: () => null, onSome: (one) => GroupTag(h, one) }),
        );
        return Facts(h, [
          [texts.customers.people.owner, h.div(UserLink(h, visit, owner), owner.email !== email && faint(owner.email))],
          [messages.entrance.signIn.email, email],
          [labels.phone, phone === null ? null : h.a.attr("href", `tel:${phone}`).children(format.phone(phone))],
          [labels.company, company],
          [
            labels.address,
            address === null
              ? null
              : h.div(
                  ...Array.map([...postal, format.country(address.country)], (line, index) =>
                    h.div.key(`${index}`).children(line),
                  ),
                ),
          ],
          [
            labels.taxId,
            taxIdState === null
              ? taxId
              : h.div
                  .class("row")
                  .children(
                    h.a.attr("href", StaffRoute.CustomerTaxId.href({ params })).children(taxId),
                    TaxIdBadge(h, texts, taxIdState),
                  ),
          ],
          [labels.language, endonyms[language]],
          ...keptFactsWith(words, found.fields, ({ key }) =>
            FieldPassword(h, {
              props: {
                id: { id: params.id, key },
                label: texts.sales.service.showPassword,
                hint: texts.sales.shownHint,
              },
            }),
          ),
          [labels.group, group],
          [labels.payer, found.payer?.name ?? null],
          [
            labels.unwanted,
            Array.isReadonlyArrayEmpty(found.unwanted)
              ? null
              : format.list(Array.map(found.unwanted, (kind) => messages.vocabulary.mailKind[kind])),
          ],
          [labels.gateway, found.gateway === null ? null : moduleName(found.gateway, words.naming)],
          [einvoice.format, receiving.format === null ? null : messages.vocabulary.einvoiceFormat[receiving.format]],
          [einvoice.leitwegId, receiving.leitwegId],
          [einvoice.reference, receiving.reference],
          [einvoice.peppolValue, receiving.peppolId === null ? null : peppolIdText(receiving.peppolId)],
          [labels.exempt, Array.isReadonlyArrayEmpty(exempt) ? null : format.list(exempt)],
          [labels.since, Moment(h, words, found.createdAt)],
          [labels.lastLogin, found.lastLoginAt === null ? labels.never : Moment(h, words, found.lastLoginAt)],
        ]);
      };

      /** What the form in front of the page is about, if the address asks for one that is allowed. */
      const headlineOf = ({ name }: Found): string | null => {
        if (search.form === undefined) return null;
        if (search.form === "due") return visit.may("billing.change") ? billing.ahead.due : null;
        const isAllowed = visit.may("customers.delete") && (search.form === "erase" || visit.may("customers.access"));
        return isAllowed ? { merge, erase }[search.form].title(name) : null;
      };

      return CustomerPage(h, h.reads, customer, "Customer", (found) =>
        h.div.class("stack-l stack").children(
          found.status !== "closed" && actions,
          money(found),
          h.div
            .class("columns columns-l")
            .children(h.section.class("stack").children(h.h2(own.about), about(found)), Standing(h, { props: found })),
          Totals(h, { props: { id: params.id } }),
          Front(h, {
            props: { title: headlineOf(found), name: "form" },
            slots: {
              form:
                search.form === undefined
                  ? null
                  : search.form === "due"
                    ? DueInvoices(h, { props: { id: params.id } })
                    : Endings(h, { props: { customer: found, form: search.form } }),
            },
          }),
          h.div.class("columns columns-l").children(
            visit.sees("Services") &&
              Brief(h, words, services, {
                title: titles.Services,
                all: { label: own.all.services, href: StaffRoute.Services.href({ search: ofCustomer }) },
                what: (service) => ServiceLink(h, words, visit, service),
                state: ({ status }) => ServiceBadge(h, words, status),
              }),
            visit.sees("Domains") &&
              Brief(h, words, domains, {
                title: titles.Domains,
                all: { label: own.all.domains, href: StaffRoute.Domains.href({ search: ofCustomer }) },
                what: (domain) =>
                  h.div(
                    DomainLink(h, words, visit, domain),
                    domain.expiresOn !== null && faint(own.expires(format.day(domain.expiresOn))),
                  ),
                state: ({ status }) => DomainBadge(h, words, status),
              }),
            visit.sees("Invoices") &&
              Brief(h, words, invoices, {
                title: titles.Invoices,
                all: { label: own.all.invoices, href: StaffRoute.Invoices.href({ search: ofCustomer }) },
                what: (invoice) =>
                  h.div(InvoiceLink(h, words, visit, invoice), faint(own.due(format.day(invoice.dueOn)))),
                state: ({ total }) => h.div.class("number").children(format.money(total)),
              }),
            visit.sees("Orders") &&
              Brief(h, words, orders, {
                title: titles.Orders,
                all: { label: own.all.orders, href: StaffRoute.Orders.href({ search: ofCustomer }) },
                what: (order) => h.div(OrderLink(h, visit, order), faint(format.day(order.placedOn))),
                state: ({ status }) => OrderBadge(h, words, status),
              }),
            visit.sees("Tickets") &&
              Brief(h, words, tickets, {
                title: titles.Tickets,
                all: { label: own.all.tickets, href: StaffRoute.Tickets.href({ search: ofCustomer }) },
                what: ({ id, lastReplyAt, subject }) =>
                  h.div(
                    h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject),
                    faint(format.instant(lastReplyAt)),
                  ),
                state: ({ status }) => TicketBadge(h, words, status),
              }),
            ProjectsOf(h, { props: { of: { _tag: "Customer", customerId: params.id } } }),
            visit.sees("Billables") &&
              Brief(h, words, billables, {
                title: titles.Billables,
                all: { label: own.all.billables, href: StaffRoute.Billables.href({ search: ofCustomer }) },
                what: ({ description, id, plan }) =>
                  h.div(
                    h.a.attr("href", StaffRoute.Billable.href({ params: { id } })).children(description),
                    faint(planText({ texts, words }, plan)),
                  ),
                state: ({ cost }) => h.span(format.money(cost)),
              }),
            visit.sees("Quotes") &&
              Brief(h, words, quotes, {
                title: titles.Quotes,
                all: { label: own.all.quotes, href: StaffRoute.Quotes.href({ search: ofCustomer }) },
                what: ({ id, number, subject }) =>
                  h.div(h.a.attr("href", StaffRoute.Quote.href({ params: { id } })).children(subject), faint(number)),
                state: ({ stage }) => QuoteBadge(h, words, stage),
              }),
            Brief(h, words, mails, {
              title: titles.CustomerMails,
              all: { label: own.all.mails, href: StaffRoute.CustomerMails.href({ params }) },
              what: ({ id, recipient, subject }) =>
                h.div(
                  h.a
                    .attr("href", StaffRoute.CustomerMail.href({ params: { id: params.id, mail: id } }))
                    .children(subject),
                  faint(recipient),
                ),
              state: ({ createdAt }) => faint(format.instant(createdAt)),
            }),
            visit.sees("Activities") &&
              Brief(h, words, activities, {
                title: titles.Activities,
                all: { label: own.all.activities, href: StaffRoute.Activities.href({ search: ofCustomer }) },
                what: ({ activity, actor, name }) =>
                  h.div(activityText(h.reads, activity), faint(name ?? messages.vocabulary.actorKind[actor])),
                state: ({ createdAt }) => faint(format.instant(createdAt)),
              }),
          ),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      Act.layer,
      ShowPassword.layer,
      GetCustomer.layer,
      ListGroups.layer,
      Records.ListCustomerServices.layer,
      Records.ListCustomerBillables.layer,
      Records.ListCustomerDomains.layer,
      Records.ListCustomerInvoices.layer,
      Records.ListCustomerQuotes.layer,
      Records.ListCustomerOrders.layer,
      Records.ListCustomerTickets.layer,
      Records.ListCustomerMails.layer,
      Records.ListCustomerActivities.layer,
    ]),
  );
