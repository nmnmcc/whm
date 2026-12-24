/**
 * The customer who asks: what they have and owe here, and what was done for
 * them last. Everyone sees of it what they may see elsewhere.
 */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import { Loaded } from "#components/Loaded";
import { Log } from "#components/Log";
import { Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { CustomerBadge, DomainBadge, ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { type CustomerId, UserId } from "#domain/Ids";
import type { StaffInvoiceFilter } from "#domain/Invoices";
import { CustomerName } from "#domain/Reference";
import { activityText } from "#localization/ActivityText";

import { CustomerLink, DomainLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCustomer } from "../customers/Frame.ts";
import { PinCheck } from "../customers/PinCheck.ts";
import * as Records from "../customers/Records.ts";

/** Few enough that what follows is seen too. */
const few = 5;

const unpaidOf = (customerId: CustomerId): StaffInvoiceFilter => ({ customerId, status: "unpaid" });

export const TicketCustomer = Html.component({
  name: "TicketCustomer",
  props: Schema.Struct({
    customer: CustomerName,
    /** Who asks for them, if they sign in. */
    userId: Schema.NullOr(UserId),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: GetCustomer,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Customer") ? { params: { id: customer.id } } : undefined,
    },
    invoices: {
      query: Records.ListCustomerInvoices,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Invoices") ? { query: unpaidOf(customer.id) } : undefined,
    },
    services: {
      query: Records.ListCustomerServices,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Services") ? { query: { customerId: customer.id } } : undefined,
    },
    domains: {
      query: Records.ListCustomerDomains,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Domains") ? { query: { customerId: customer.id } } : undefined,
    },
    activities: {
      query: Records.ListCustomerActivities,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Activities") ? { query: { customerId: customer.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { customer, userId } = h.props;
      const { activities, domains, found, invoices, services } = h.queries;
      const { format, messages } = words;
      const { customer: about, fields: labels, list } = texts.customers;
      const { titles } = texts;
      const search = { customerId: customer.id };
      const faint = (text: string) => h.div.class("faint small").children(text);

      const known = Option.getOrNull(AsyncResult.value(found));
      const balances = visit.sees("Invoices") ? known : null;

      return h.div.class("stack stack-l").children(
        Part(
          h,
          { title: titles.Customer },
          Facts(h, [
            [labels.name, CustomerLink(h, words, visit, customer)],
            [list.status, known === null ? null : CustomerBadge(h, words, known.status)],
            [labels.unpaid, balances === null ? null : format.money(balances.unpaid)],
            [labels.credit, balances === null ? null : format.money(balances.credit)],
          ]),
        ),
        visit.sees("Invoices") &&
          Brief(h, words, invoices, {
            title: titles.Invoices,
            all: { label: messages.common.all, href: StaffRoute.Invoices.href({ search }) },
            empty: { add: null },
            what: (invoice) =>
              h.div(
                InvoiceLink(h, words, visit, invoice),
                faint(about.due(format.day(invoice.dueOn))),
                invoice.dueOn < words.today && Status(h, "bad", texts.billing.overdue),
              ),
            state: ({ balance }) => h.span.class("number").children(format.money(balance)),
          }),
        visit.sees("Services") &&
          Brief(h, words, services, {
            title: titles.Services,
            all: { label: messages.common.all, href: StaffRoute.Services.href({ search }) },
            empty: { add: null },
            what: (service) =>
              h.div(
                ServiceLink(h, words, visit, service),
                faint(`${format.money(service.recurring)} · ${messages.vocabulary.cycle[service.cycle]}`),
                service.nextDue !== null && faint(about.due(format.day(service.nextDue))),
              ),
            state: ({ status }) => ServiceBadge(h, words, status),
          }),
        visit.sees("Domains") &&
          Brief(h, words, domains, {
            title: titles.Domains,
            all: { label: messages.common.all, href: StaffRoute.Domains.href({ search }) },
            empty: { add: null },
            what: (domain) =>
              h.div(
                DomainLink(h, words, visit, domain),
                faint(
                  `${format.money(domain.recurring)} · ${texts.sales.order.years(words.format.count(domain.years))}`,
                ),
                faint(about.due(format.day(domain.nextDue))),
              ),
            state: ({ status }) => DomainBadge(h, words, status),
          }),
        visit.sees("Activities") &&
          Part(
            h,
            {
              title: titles.Activities,
              more: h.a.attr("href", StaffRoute.Activities.href({ search: search })).children(messages.common.all),
            },
            Loaded(h, words, activities, ({ entries }) =>
              Log(
                h,
                Array.map(Array.take(entries, few), ({ activity, actor, createdAt, id, name }) => ({
                  key: id,
                  when: format.instant(createdAt),
                  who: name ?? messages.vocabulary.actorKind[actor],
                  what: activityText(h.reads.words, activity),
                })),
              ),
            ),
          ),
        userId !== null &&
          visit.site.phonePin &&
          visit.may("customers.access") &&
          PinCheck(h, { key: userId, props: { userId } }),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      Records.ListCustomerInvoices.layer,
      Records.ListCustomerServices.layer,
      Records.ListCustomerDomains.layer,
      Records.ListCustomerActivities.layer,
    ]),
  );
