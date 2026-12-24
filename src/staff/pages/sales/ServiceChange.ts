/** What staff change about a running service, with what that costs before it is done: its plan and options, or its due day. */
import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Day } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { InvoiceName } from "#domain/Reference";
import { counted } from "#localization/Counted";

import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ChangingPlan } from "./ChangingPlan.ts";
import { GetService } from "./GetService.ts";
import { MovingDueDay } from "./MovingDueDay.ts";

const Message = UiSchema.TaggedEnum({ Changed: { invoice: Schema.NullOr(InvoiceName) } });

const { Invoice: payment, Service: origin } = Router.navigable(StaffRoute);

export const ServiceChange = Html.component({
  name: "ServiceChange",
  props: Schema.Struct({ route: StaffRoute.subset(["ServiceChange"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { service: { query: GetService, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: {
      /** Goes on to the invoice that the customer has got, or back to the service as it is now. */
      Changed: ($, { invoice }) =>
        $.run(
          (invoice !== null && $.reads.visit.may("billing")
            ? payment.push({ params: { id: invoice.id } })
            : origin.push({ params: $.props.route.params })
          ).pipe(Command.asNoop),
        ),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { sales, titles } = texts;
      const { change: own } = sales;
      const { params, search } = h.props.route;
      const isDay = search.kind === "day";
      const { cycle: cycles } = messages.vocabulary;
      return LoadedPage(h, words, h.queries.service, (service) => {
        const { customer, cycle, nextDue, product, quantity, recurring, status } = service;
        const onEmit = {
          Done: ({ invoice }: { readonly invoice: typeof InvoiceName.Type | null }) => Message.Changed({ invoice }),
        };
        return Page(h, {
          props: { title: titles.ServiceChange },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: ServiceBadge(h, words, status),
                about: ServiceLink(h, words, visit, service),
              }),
              Views(h, titles.ServiceChange, [
                { label: own.plan, href: StaffRoute.ServiceChange.href({ params }), isCurrent: !isDay },
                {
                  label: own.day,
                  href: StaffRoute.ServiceChange.href({ params, search: { kind: "day" } }),
                  isCurrent: isDay,
                },
              ]),
              Figures(h, [
                [titles.Customer, CustomerLink(h, words, visit, customer)],
                [messages.common.change.plan, counted(words, words.translate(product), quantity)],
                [messages.common.change.cycle, cycles[cycle]],
                [sales.service.paidUntil, nextDue === null ? null : Day(h, words, nextDue)],
                [sales.price, format.money(recurring)],
              ]),
              isDay
                ? MovingDueDay(h, { props: { id: service.id }, onEmit })
                : ChangingPlan(h, { props: { service }, onEmit }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetService.layer]));
