/** Another plan, another term or other options for the service of a customer, with what that costs before it is done. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { ChangeTable, Offered } from "#components/Changes";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { ServiceChange as Change } from "#domain/Upgrades";
import { counted } from "#localization/Counted";

import { queries } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetService } from "./GetService.ts";
import { ChangeService, OptionsForm } from "./OptionsForm.ts";

class ListChanges extends UiHttpApi.QueryService<ListChanges>()("staff/ListChanges", {
  ...queries,
  group: "staffServices",
  endpoint: "changes",
}) {}
class ListOptions extends UiHttpApi.QueryService<ListOptions>()("staff/ListServiceOptions", {
  ...queries,
  group: "staffServices",
  endpoint: "options",
}) {}

const ChangeButton = Action.make("ChangeButton", Schema.Struct({ id: ServiceId, ...Change.fields }), {
  command: ChangeService,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Ordered: { invoice: Schema.NullOr(InvoiceName) } });

const { Invoice: payment, Service: origin } = Router.navigable(StaffRoute);

export const ServiceChange = Html.component({
  name: "ServiceChange",
  props: Schema.Struct({ route: StaffRoute.subset(["ServiceChange"]) }),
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
      /** Goes on to the invoice that the customer has got, or back to the service as it is now. */
      Ordered: ($, { invoice }) =>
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
      const { change: own } = texts.sales;
      const { change: common } = messages.common;
      return LoadedPage(h, words, h.queries.service, (service) => {
        const { choices, customer, cycle, id, product, productId, quantities, quantity, recurring } = service;
        return Page(h, {
          props: { title: texts.titles.ServiceChange },
          view: (page) =>
            h.article.class("stack stack-l").children(
              h.div
                .class("stack")
                .children(
                  page.title(h.h1),
                  h.div
                    .class("row")
                    .children(ServiceLink(h, words, visit, service), CustomerLink(h, words, visit, customer)),
                  h.p(
                    own.now(
                      counted(words, words.translate(product), quantity),
                      messages.vocabulary.cycle[cycle],
                      format.money(recurring),
                    ),
                  ),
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
      });
    },
  })
  .pipe(Component.provide([GetService.layer, ListChanges.layer, ListOptions.layer, ChangeService.layer]));
