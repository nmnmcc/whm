/** What a running service can be changed to: another plan, another term, or other options. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { ChangeTable, Offered } from "#components/Changes";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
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
import { GetService } from "./GetService.ts";
import { ChangeService, OptionsForm } from "./OptionsForm.ts";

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
      const { change: common } = messages.common;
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
                  h.h2(common.plans),
                  Offered(h, words, h.queries.changes, (changes) =>
                    ChangeTable(h, words, own, changes, (change, doubt) =>
                      ChangeButton(h, {
                        key: `${change.product.id} ${change.cycle}`,
                        props: {
                          subject: {
                            id,
                            productId: change.product.id,
                            ...Struct.pick(change, ["cycle", "quantity", "choices"]),
                          },
                          label: common.choose,
                          doubt,
                        },
                        onEmit: { Done: ({ result }) => Message.Ordered({ invoice: result }) },
                      }),
                    ),
                  ),
                ),
                // As long as nothing can be changed, the reason is said above.
                productId !== null &&
                  Option.isSome(AsyncResult.value(h.queries.changes)) &&
                  Offered(h, words, h.queries.options, (options) =>
                    Array.isReadonlyArrayEmpty(options) && quantities !== "scaling"
                      ? h.div
                      : h.section.class("stack").children(
                          h.h2(common.options),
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
