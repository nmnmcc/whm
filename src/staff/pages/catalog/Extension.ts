/** An extension: what it costs and what is left of that, how its domains are registered, and what comes after their expiry. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { SelectField } from "#components/Control";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as Order from "#components/Order";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { ExtensionEdit } from "#domain/Extensions";
import { Extension as ExtensionName } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ExtensionInputs } from "./ExtensionForm.ts";
import {
  GetCatalogChoices,
  GetCostState,
  ListCurrencies,
  ListExtensions,
  SellButton,
  SellExtensions,
} from "./Parts.ts";

class GetExtension extends UiHttpApi.QueryService<GetExtension>()("staff/GetExtension", {
  ...queries,
  group: "catalog",
  endpoint: "extension",
}) {}
class EditExtension extends UiHttpApi.CommandService<EditExtension>()("staff/EditExtension", {
  ...commands,
  group: "catalog",
  endpoint: "editExtension",
}) {}
class RemoveExtension extends UiHttpApi.CommandService<RemoveExtension>()("staff/RemoveExtension", {
  ...commands,
  group: "catalog",
  endpoint: "removeExtension",
}) {}

const EditForm = Form.about("EditForm", ExtensionName, {
  input: ExtensionEdit,
  command: EditExtension,
  args: (payload, extension) => ({ params: { extension }, payload }),
});
const filled = Form.filled(ExtensionEdit);

const RemoveButton = Action.make("RemoveButton", ExtensionName, {
  command: RemoveExtension,
  needs: "catalog.delete",
  args: (extension) => ({ params: { extension } }),
  backTo: () => StaffRoute.Extensions.href(),
});

class ArrangeExtensions extends UiHttpApi.CommandService<ArrangeExtensions>()("staff/ArrangeExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeExtensions",
}) {}

/** Its place in the store. */
const ExtensionOrder = Order.make(
  "ExtensionOrder",
  { id: ExtensionName, about: Schema.Null },
  { command: ArrangeExtensions, args: (payload) => ({ payload }) },
);

const Message = UiSchema.TaggedEnum({
  CurrencyPicked: { currency: Schema.String },
  GroupPicked: { group: Schema.String },
});

/** The choice of no group in particular. */
const everyone = "everyone";

export const Extension = Html.component({
  name: "Extension",
  props: Schema.Struct({ route: StaffRoute.subset(["Extension"]) }),
  /** In which currency, and for the customers of which group prices are shown. At first it is the default currency, and everyone. */
  model: Schema.Struct({ currency: Schema.NullOr(Schema.String), group: Schema.NullOr(Schema.String) }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    extension: { query: GetExtension, args: ({ props: { route } }) => ({ params: route.params }) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
    listed: { query: ListExtensions, args: () => ({ query: {} }) },
    state: { query: GetCostState, args: () => ({}) },
  },
})
  .make({
    init: () => ({ currency: null, group: null }),
    update: {
      CurrencyPicked: ($, { currency }) => $.set({ ...$.model, currency }),
      GroupPicked: ($, { group }) => $.set({ ...$.model, group: group === everyone ? null : group }),
    },
    view: (h, model) => {
      const { texts, words } = h.reads;
      const { catalog, titles } = texts;
      const { format, messages, naming } = words;
      const own = catalog.extensions;
      const { choices, currencies, extension: wanted, listed, state } = h.queries;
      const found = AsyncResult.all({ wanted, listed, choices, currencies, state });
      return LoadedPage(h, words, found, ({ wanted: { extension, isOnSale, ...edited }, ...data }) => {
        const entry = Array.findFirst(data.listed, (one) => one.extension === extension);
        const standard = Array.findFirst(data.currencies, ({ isDefault }) => isDefault);
        const name = format.host(extension);

        const figures = Option.match(Option.all({ entry, standard }), {
          onNone: () => null,
          onSome: ({ entry: { costs, domains, margins, registrar }, standard: currency }) => {
            const money = (amount: Amount | null) => (amount === null ? "–" : format.money({ amount, currency }));
            const net = (margins.register ?? 0) + (costs.register ?? 0);
            const readAt = Option.getOrNull(
              Option.map(
                Array.findFirst(data.state.registrars, (one) => one.registrar === registrar),
                Struct.get("readAt"),
              ),
            );
            return Figures(h, [
              [own.registrar, registrar === null ? own.noRegistrar : moduleName(registrar, naming)],
              [own.cost, money(costs.register)],
              [own.margin, h.span.class((margins.register ?? 0) < 0 && "late").children(money(margins.register))],
              [own.marginShare, margins.register === null || net <= 0 ? null : format.share(margins.register, net)],
              [titles.Domains, format.number(domains)],
              [own.costsRead, readAt === null ? null : Moment(h, words, readAt)],
            ]);
          },
        });

        const { customerGroups } = data.choices;
        const shown = Option.map(
          Option.orElse(
            Array.findFirst(data.currencies, ({ code }) => code === model.currency),
            () => standard,
          ),
          (currency) => ({
            currency,
            group: Option.getOrNull(Array.findFirst(customerGroups, ({ id }) => id === model.group)),
          }),
        );

        const picks = (currency: string) =>
          h.div.class("row").children(
            data.currencies.length > 1 &&
              SelectField(h, words, {
                id: "shown-currency",
                name: "shown-currency",
                label: own.currency,
                isRequired: true,
                options: Array.map(data.currencies, ({ code }) => ({
                  value: code,
                  label: code,
                })),
                value: currency,
                onPick: (picked) => Message.CurrencyPicked({ currency: picked }),
              }),
            customerGroups.length > 0 &&
              SelectField(h, words, {
                id: "shown-group",
                name: "shown-group",
                label: own.payers,
                isRequired: true,
                options: [
                  { value: everyone, label: own.everyone },
                  ...Array.map(customerGroups, (group) => ({ value: group.id, label: group.name })),
                ],
                value: model.group ?? everyone,
                onPick: (group) => Message.GroupPicked({ group }),
              }),
          );

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: isOnSale ? Status(h, "good", own.views.onSale) : Status(h, "quiet", own.views.off),
                actions: [
                  SellButton(h, {
                    props: {
                      subject: { extensions: [extension], isOnSale: !isOnSale },
                      label: isOnSale ? own.stop : own.sell,
                      look: "side",
                    },
                  }),
                  data.listed.length > 1 &&
                    ExtensionOrder(h, {
                      props: {
                        id: extension,
                        about: null,
                        all: Array.map(data.listed, Struct.get("extension")),
                        label: name,
                      },
                    }),
                  RemoveButton(h, {
                    props: {
                      subject: extension,
                      label: messages.common.remove,
                      look: "bad",
                      doubt: { question: catalog.question(name), consequence: catalog.consequence },
                    },
                  }),
                ],
              }),
              figures,
              Option.isSome(entry) &&
                Option.isSome(shown) &&
                EditForm(h, {
                  props: { subject: extension, initial: filled(edited) },
                  view: (form) =>
                    ExtensionInputs(h, words, texts, form, {
                      choices: data.choices,
                      currencies: data.currencies,
                      entry: entry.value,
                      shown: shown.value,
                      picks: picks(shown.value.currency.code),
                    }),
                }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetExtension.layer,
      ListExtensions.layer,
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      GetCostState.layer,
      EditExtension.layer,
      SellExtensions.layer,
      ArrangeExtensions.layer,
      RemoveExtension.layer,
    ]),
  );
