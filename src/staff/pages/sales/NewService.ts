/** A service that a customer has already, as staff enter it: one of the products, or anything else. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { ChoiceField, choicesOf, Settings, settingsOf } from "#components/Choices";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, ServiceId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { isBilledInOrder, NewService as Input, type ServicePlaces } from "#domain/Services";

import { commands } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetService } from "./GetService.ts";
import { RecordGroups } from "./RecordGroups.ts";
import { ListPlaces, ServiceFields } from "./ServiceFields.ts";
import { ChosenProduct, GetChoosable } from "./SoldFields.ts";

class EnterService extends UiHttpApi.CommandService<EnterService>()("staff/EnterService", {
  ...commands,
  group: "selling",
  endpoint: "enterService",
}) {}

const EnterForm = Form.about("EnterServiceForm", CustomerId, {
  input: Schema.Struct({ ...Struct.omit(Input.fields, ["choices"]), settings: Settings }).check(isBilledInOrder),
  command: EnterService,
  args: ({ settings, ...payload }, id) => ({ params: { id }, payload: { ...payload, choices: choicesOf(settings) } }),
});

const Message = UiSchema.TaggedEnum({ Entered: { id: ServiceId } });

const { Service: address } = Router.navigable(StaffRoute);

export const NewService = Html.component({
  name: "NewService",
  props: Schema.Struct({ route: StaffRoute.subset(["NewService"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    places: { query: ListPlaces, args: () => ({}) },
    parent: {
      query: GetService,
      args: ({
        props: {
          route: {
            search: { parent: id },
          },
        },
      }) => (id === undefined ? undefined : { params: { id } }),
    },
  },
})
  .make({
    init: () => null,
    update: { Entered: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { sales, titles } = texts;
      const own = sales.enter;
      const { params, search } = h.props.route;
      const { id } = params;
      const { parent: parentId = null } = search;

      const entering = (places: ServicePlaces, currency: Currency) =>
        EnterForm(h, {
          props: {
            subject: id,
            initial: {
              parentId,
              item: { _tag: "Custom", custom: { name: {}, taxable: true } },
              settings: {},
              quantity: 1,
              serverId: null,
              status: "active",
              domain: null,
              username: "",
              ip: "",
              registeredOn: words.today,
              firstAmount: 0,
              isInvoiced: false,
              billing: { _tag: "Recurring", cycle: "monthly", amount: noNumber, nextDue: "", completesOn: null },
              endsOn: null,
              overdueExempt: false,
              spareUntil: null,
              subscription: "",
              gateway: null,
              notes: "",
            },
          },
          onEmit: { Sent: ({ result }) => Message.Entered({ id: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            const settings = fields.cell("settings");
            const { billing, item } = value;
            const product =
              item._tag === "Product"
                ? Array.findFirst(places.products, (each) => each.id === item.productId)
                : Option.none();
            const shared = ServiceFields(
              words,
              texts,
              fields,
              { path: "", value, set: (next) => set({ ...value, ...next }) },
              {
                places,
                currency,
                isAddon: parentId !== null,
                mayLink: visit.may("services.passwords"),
                stored: null,
              },
            );
            const status = fields.select(fields.cell("status"), {
              label: sales.state,
              options: Array.map(Input.fields.status.literals, (each) => ({
                value: each,
                label: vocabulary.serviceStatus[each],
              })),
            });
            const options = Option.match(product, {
              onNone: () => null,
              onSome: ({ id: productId }) =>
                ChosenProduct(h, {
                  props: { id, productId, cycle: billing.cycle },
                  view: ({ choosable }) =>
                    Loaded(h, words, choosable, ({ options: offered }) => {
                      const complete = { ...settings, value: { ...settingsOf(offered, []), ...settings.value } };
                      return h.div
                        .class("stack")
                        .children(
                          ...Array.map(offered, (option) =>
                            h.div.key(option.id).children(ChoiceField(words, fields, complete, option)),
                          ),
                        );
                    }),
                }),
            });
            return fields.sheet(
              ...RecordGroups(fields, own.groups, {
                what: [status, ...shared.what, shared.quantity, shared.domain, options],
                where: shared.isPlaced ? [shared.server, shared.username, shared.password, shared.ip] : [],
                money: [
                  shared.cycle,
                  shared.price,
                  shared.first,
                  shared.way,
                  shared.subscription,
                  fields.checkbox(fields.cell("isInvoiced"), { label: own.isInvoiced, hint: own.isInvoicedHint }),
                ],
                dates: [
                  fields.day(fields.cell("registeredOn"), { label: sales.service.since }),
                  shared.nextDue,
                  shared.completesOn,
                  shared.endsOn,
                  fields.checkbox(fields.cell("overdueExempt"), { label: sales.service.overdueExempt }),
                  shared.spareUntil,
                ],
              }),
              shared.notes,
              fields.submit(words.messages.common.save),
            );
          },
        });

      const title = parentId === null ? titles.NewService : titles.NewAddon;
      return ChosenCustomer(h, {
        props: { chosen: id },
        view: ({ card }) =>
          LoadedPage(h, words, AsyncResult.all({ customer: card, places: h.queries.places }), ({ customer, places }) =>
            Page(h, {
              props: { title },
              view: (page) =>
                h.section.class("stack").children(
                  page.title(h.h1),
                  Facts(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [
                      sales.service.parent,
                      parentId === null
                        ? null
                        : Loaded(h, words, h.queries.parent, (parent) => ServiceLink(h, words, visit, parent)),
                    ],
                  ]),
                  entering(places, customer.currency),
                ),
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([customerQueries, ListPlaces.layer, GetService.layer, GetChoosable.layer, EnterService.layer]),
  );
