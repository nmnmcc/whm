/** What a running service can be changed to: another plan, another term, or other options. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { ServiceChange } from "#domain/Upgrades";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ChangeService, consequenceOf, Offered } from "./Change.ts";
import { OptionsForm } from "./OptionsForm.ts";
import { GetService } from "./Service.ts";

class ListChanges extends UiHttpApi.QueryService<ListChanges>()("customer/ListChanges", {
  ...queries,
  group: "services",
  endpoint: "changes",
}) {}
class ListOptions extends UiHttpApi.QueryService<ListOptions>()("customer/ListOptions", {
  ...queries,
  group: "services",
  endpoint: "options",
}) {}

const ChangeButton = Action.make("ChangeButton", Schema.Struct({ id: ServiceId, ...ServiceChange.fields }), {
  command: ChangeService,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Ordered: { invoice: Schema.NullOr(InvoiceName) } });

const { Invoice: payment, Service: origin } = Router.navigable(CustomerRoute);

export const ServiceUpgrade = Html.component({
  name: "ServiceUpgrade",
  props: Schema.Struct({ route: CustomerRoute.subset(["ServiceUpgrade"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    service: { query: GetService, args: ({ props }) => ({ params: props.route.params }) },
    changes: { query: ListChanges, args: ({ props }) => ({ params: props.route.params }) },
    options: { query: ListOptions, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      /** Goes on to what is to be paid, or back to the service as it is now. */
      Ordered: ($, { invoice }) => {
        const { session } = $.reads.visit;
        return $.run(
          (invoice !== null && session !== null && mayAccess(session, "billing")
            ? payment.push({ params: { id: invoice.id } })
            : origin.push({ params: $.props.route.params })
          ).pipe(Command.asNoop),
        );
      },
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { services } = texts;
      const { upgrade: own } = services;
      const { cycle: cycles } = messages.vocabulary;
      return LoadedPage(
        h,
        words,
        h.queries.service,
        ({ choices, cycle, domain, id, product, productId, quantities, quantity, recurring }) => {
          const plan = words.translate(product);
          return Page(h, {
            props: { title: texts.titles.ServiceUpgrade, isPrivate: true },
            view: (page) =>
              h.section.class("stack stack-l").children(
                h.div
                  .class("stack")
                  .children(
                    h.a
                      .attr("href", CustomerRoute.Service.href({ params: { id } }))
                      .children(domain === null ? plan : services.title(plan, format.host(domain))),
                    page.title(h.h1),
                    h.p(own.now(counted(words, plan, quantity), cycles[cycle], format.money(recurring))),
                  ),
                h.section.class("stack").children(
                  h.h2(own.plans),
                  Offered(h, words, h.queries.changes, (changes) =>
                    Table(h, words, {
                      rows: changes,
                      key: (change) => `${change.product.id} ${change.cycle}`,
                      empty: own.none,
                      columns: [
                        { name: own.plan, cell: (change) => words.translate(change.product.name) },
                        { name: services.service.cycle, cell: (change) => cycles[change.cycle] },
                        {
                          name: own.after,
                          needsName: true,
                          cell: (change) => format.money(change.recurring),
                          isNumber: true,
                        },
                        {
                          name: services.addons.dueNow,
                          needsName: true,
                          cell: ({ due }) => (due.amount > 0 ? format.money(due) : null),
                          isNumber: true,
                        },
                        {
                          name: null,
                          cell: (change) =>
                            ChangeButton(h, {
                              key: `${change.product.id} ${change.cycle}`,
                              props: {
                                subject: {
                                  id,
                                  productId: change.product.id,
                                  cycle: change.cycle,
                                  quantity: change.quantity,
                                  choices: change.choices,
                                },
                                label: own.choose,
                                doubt: {
                                  question: own.question(words.translate(change.product.name), cycles[change.cycle]),
                                  consequence: consequenceOf(words, services, change.due),
                                },
                              },
                              onEmit: { Done: ({ result }) => Message.Ordered({ invoice: result }) },
                            }),
                        },
                      ],
                    }),
                  ),
                ),
                // As long as nothing can be changed, the reason is said above.
                productId !== null &&
                  Option.isSome(AsyncResult.value(h.queries.changes)) &&
                  Offered(h, words, h.queries.options, (options) =>
                    Array.isReadonlyArrayEmpty(options) && quantities !== "scaling"
                      ? h.div
                      : h.section.class("stack").children(
                          h.h2(own.options),
                          OptionsForm(h, {
                            props: {
                              subject: { id, productId, cycle },
                              quantity,
                              isScaling: quantities === "scaling",
                              choices,
                              options,
                            },
                            onEmit: { Ordered: ({ invoice }) => Message.Ordered({ invoice }) },
                          }),
                        ),
                  ),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([GetService.layer, ListChanges.layer, ListOptions.layer, ChangeService.layer]));
