/** How a customer ends a service: when, what becomes of its domain, and what follows from it. */
import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { type Effect, Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Day } from "#components/Show";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { ServiceId } from "#domain/Ids";
import { Cancellation, OwnServiceView } from "#domain/Services";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Prices } from "../products/Cells.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { EndService } from "./Ending.ts";
import { planOf, titleOf } from "./Frame.ts";
import { rightsOf } from "./Rights.ts";

const CancelForm = Form.about("CancelForm", ServiceId, {
  input: Cancellation,
  command: EndService,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Cancelled: {} });

export const Cancel = Html.component({
  name: "Cancel",
  props: Schema.Struct({ service: OwnServiceView }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Cancelled: ($) => $.run(going($.props.service).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { cancel: own, list, service: common, times, title } = texts.services;
      const { service } = h.props;
      const { domain, id, nextDue, owed, recurring, registration } = service;
      const { may } = rightsOf(visit, service);
      const name = titleOf(words, service);
      const isLeaving = registration !== null && registration.autoRenew && may("domains.change");
      const nothing = own.refund(format.money({ ...recurring, amount: Amount.zero }));

      const effects = ({ kind, stopDomain }: typeof Cancellation.Encoded): ReadonlyArray<Effect> => [
        ...(owed === null || owed.number === null
          ? []
          : [
              owed.isWaived
                ? {
                    icon: "invoice" as const,
                    name: own.withdrawsInvoice(owed.number),
                    end: format.money({ ...owed.balance, amount: Amount.negate(owed.balance.amount) }),
                  }
                : { icon: "invoice" as const, name: own.reducesInvoice(owed.number) },
            ]),
        ...(stopDomain && registration !== null
          ? [
              {
                icon: "domain" as const,
                name: times.domainEnds,
                end: format.day(registration.expiresOn ?? registration.nextDue),
              },
            ]
          : []),
        {
          icon: "delete",
          name: common.deletion,
          end: format.day(kind === "immediate" || nextDue === null ? today : nextDue),
        },
      ];

      return Page(h, {
        props: { title: own.title, headTitle: title(own.title, name), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Figures(h, [
              [domain === null ? list.service : texts.home.plan, planOf(words, service)],
              [texts.home.renewal, nextDue === null ? null : Day(h, words, nextDue)],
              [
                own.unpaid,
                owed === null
                  ? null
                  : may("billing")
                    ? h.a.attr("href", CustomerRoute.Invoice.href({ params: { id: owed.id } })).children(owed.number)
                    : owed.number,
              ],
              [list.price, Prices(h, words, texts, service)],
            ]),
            CancelForm(h, {
              props: {
                success: null,
                subject: id,
                initial: { kind: nextDue === null ? "immediate" : "end_of_period", reason: "", stopDomain: false },
              },
              onEmit: { Sent: () => Message.Cancelled() },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const stopping = fields.cell("stopDomain");
                return fields.beside(
                  h.div.class("form").children(
                    fields.radios(fields.cell("kind"), {
                      label: own.end,
                      options: [
                        // What has no term ends only at once.
                        ...(nextDue === null
                          ? []
                          : [
                              {
                                value: "end_of_period" as const,
                                label: own.endOfTerm(format.day(nextDue)),
                                end: nothing,
                              },
                            ]),
                        { value: "immediate", label: own.atOnce(format.day(today)), end: nothing },
                      ],
                    }),
                    isLeaving &&
                      fields.select(
                        {
                          path: stopping.path,
                          value: stopping.value ? "expires" : "renews",
                          set: (next) => stopping.set(next === "expires"),
                        },
                        {
                          label: messages.common.about(own.renewal, format.host(registration.name)),
                          options: [
                            { value: "renews", label: own.renews },
                            { value: "expires", label: own.expires },
                          ],
                        },
                      ),
                    fields.area(fields.cell("reason"), { label: own.reason }),
                  ),
                  h.div
                    .class("stack")
                    .children(
                      Effects(h, words, effects(form.whole.value)),
                      fields.finish(own.title, hrefOf(service), "bad"),
                    ),
                );
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(EndService.layer));
