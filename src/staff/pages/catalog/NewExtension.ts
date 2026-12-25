/** The short form in front of the list that takes up further extensions. What is known of each at registrars fills it in. */
import { Array, Equal, Option, pipe, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { Amount } from "#domain/Amount";
import type { CatalogChoices } from "#domain/Catalog";
import { marginOf, stepsOf } from "#domain/Costs";
import type { CurrencyView } from "#domain/Currencies";
import type { CostState, ExtensionOffers } from "#domain/ExtensionPrices";
import { ExtensionStarts, WantedExtensions } from "#domain/Extensions";
import { Extension } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { categoriesOf, registrarsOf } from "./ExtensionForm.ts";
import { GetCatalogChoices, GetCostState, ListCurrencies } from "./Parts.ts";

class GetOffers extends UiHttpApi.QueryService<GetOffers>()("staff/OfferedExtensions", {
  ...queries,
  group: "catalog",
  endpoint: "offeredExtensions",
}) {}
class StartExtensions extends UiHttpApi.CommandService<StartExtensions>()("staff/StartExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "startExtensions",
}) {}

const StartForm = Form.make("StartForm", {
  input: ExtensionStarts,
  command: StartExtensions,
  args: (payload) => ({ payload }),
  needs: "catalog.change",
});
type Start = (typeof ExtensionStarts.Encoded)["extensions"][number];

/** Asks what is known of the extensions while somebody writes them. */
const Offered = Html.component({
  name: "OfferedExtensions",
  props: WantedExtensions,
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    offers: {
      query: GetOffers,
      args: ({ props }) => (Array.isReadonlyArrayEmpty(props.extensions) ? undefined : { payload: props }),
      debounce: "400 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { offers } }) => offers });

/** What is written is an extension as soon as it reads as one, with the dot before it or without. */
const known = (names: ReadonlyArray<string>) =>
  Array.dedupe(Array.flatMap(names, (name) => Option.toArray(Schema.decodeOption(Extension)(name))));

const decodeAmount = (amount: number | null) => Option.flatMap(Option.fromNullOr(amount), Schema.decodeOption(Amount));

const kinds = ["register", "renew", "transfer"] as const;

const Message = UiSchema.TaggedEnum({ Started: {} });

export const NewExtension = Html.component({
  name: "NewExtension",
  props: Schema.Struct({
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    currencies: { query: ListCurrencies, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
    state: { query: GetCostState, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, naming } = words;
      const own = texts.catalog.extensions;
      const { choices: offeredChoices, currencies, state } = h.queries;

      const inputs = (
        form: Fields.Parts<typeof ExtensionStarts.Encoded>,
        { rule, extensions: offers }: ExtensionOffers,
        { registrars, taxes }: CostState,
        currency: CurrencyView,
        choices: CatalogChoices,
      ) => {
        const fields = Fields.of(h, words, form);
        const written = fields.cell("extensions");
        const money = (amount: Amount) => format.money({ amount, currency });
        const categories = categoriesOf(words, choices);
        const all = registrarsOf(words, choices);

        return Array.map(written.value, (start, index) => {
          const { extension } = start;
          const offer = Array.findFirst(offers, (one) => Equal.equals(known([extension]), [one.extension]));
          if (Option.isNone(offer)) return null;
          const { isHere, registrars: found } = offer.value;
          const name = format.host(offer.value.extension);
          const heading = h.h3(name);
          if (isHere)
            return h.section
              .key(extension)
              .class("stack")
              .children(heading, h.p.class("notice").children(own.start.here));

          const change = (next: Partial<Start>): typeof ExtensionStarts.Encoded => ({
            extensions: Array.map(written.value, (one, at) => (at === index ? { ...one, ...next } : one)),
          });
          const path = `extensions.${index}`;
          const registrar = start.registrar === undefined ? (found[0]?.registrar ?? null) : start.registrar;
          const asked = Array.findFirst(found, (one) => one.registrar === registrar);
          const without = Array.filter(
            registrars,
            (one) => !Array.some(found, (other) => other.registrar === one.registrar),
          );
          const costOf = (kind: (typeof kinds)[number]) =>
            Option.match(asked, {
              onNone: () => Option.getOrNull(decodeAmount(start.cost ?? null)),
              onSome: ({ costs }) => costs[kind],
            });
          /** What it would cost customers by the rule, if its cost is known. */
          const proposed = (kind: (typeof kinds)[number]) => {
            const cost = costOf(kind);
            return cost === null ? null : stepsOf(cost, rule, { own: currency, to: currency, contained: taxes }).price;
          };
          const prices = start.prices ?? {
            register: proposed("register"),
            renew: proposed("renew"),
            transfer: proposed("transfer"),
          };
          const left = (kind: (typeof kinds)[number]) => {
            const cost = costOf(kind);
            const price = decodeAmount(prices[kind]);
            return cost === null || Option.isNone(price)
              ? undefined
              : own.start.left(money(cost), money(marginOf(price.value, cost, taxes)));
          };

          return h.section
            .key(extension)
            .class("form-pairs")
            .children(
              h.div.class("stack").children(
                heading,
                fields.optionalSelect(
                  { path: `${path}.registrar`, value: registrar, set: (next) => change({ registrar: next }) },
                  {
                    label: own.registrar,
                    none: own.noRegistrar,
                    options: all,
                    hint: Array.isReadonlyArrayNonEmpty(without)
                      ? own.start.notAt(format.list(Array.map(without, (one) => moduleName(one.registrar, naming))))
                      : undefined,
                  },
                ),
                Option.isNone(asked) &&
                  fields.optionalAmount(
                    { path: `${path}.cost`, value: start.cost ?? null, set: (cost) => change({ cost }) },
                    currency,
                    { label: own.cost, hint: own.costHint },
                  ),
                ...Array.map(kinds, (kind) =>
                  fields.optionalAmount(
                    {
                      path: `${path}.prices.${kind}`,
                      value: prices[kind],
                      set: (price) => change({ prices: { ...prices, [kind]: price } }),
                    },
                    currency,
                    { label: own.start.price(own[kind]), hint: left(kind) },
                  ),
                ),
                Array.isReadonlyArrayNonEmpty(categories) &&
                  fields.checks(
                    {
                      path: `${path}.categories`,
                      value: start.categories ?? [],
                      set: (next) => change({ categories: next }),
                    },
                    { label: own.categories, options: categories },
                  ),
              ),
            );
        });
      };

      return Loaded(h, words, AsyncResult.all({ currencies, choices: offeredChoices, state }), (data) => {
        const standard = Array.findFirst(data.currencies, ({ isDefault }) => isDefault);
        return StartForm(h, {
          props: { subject: null, initial: { extensions: [] }, success: own.start.done },
          onEmit: { Sent: () => Message.Started() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { extensions } = form.whole.value;
            const names = Array.map(extensions, Struct.get("extension"));
            return Offered(h, {
              props: { extensions: Array.take(known(names), 50) },
              view: (found) =>
                fields.form(
                  fields.names(
                    {
                      path: "extensions",
                      value: names,
                      set: (next) => ({
                        extensions: Array.map(Array.dedupe(Array.map(next, String.replace(/^\./u, ""))), (extension) =>
                          pipe(
                            extensions,
                            Array.findFirst((one) => one.extension === extension),
                            Option.getOrElse((): Start => ({ extension })),
                          ),
                        ),
                      }),
                    },
                    { label: own.change.extensions, hint: own.start.hint },
                  ),
                  ...(Option.isSome(standard) && AsyncResult.isSuccess(found)
                    ? inputs(form, found.value, data.state, standard.value, data.choices)
                    : []),
                  fields.finish(
                    extensions.length === 0
                      ? words.messages.common.add
                      : own.start.create(format.count(extensions.length)),
                    h.props.back,
                  ),
                ),
            });
          },
        });
      });
    },
  })
  .pipe(
    Component.provide([
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      GetCostState.layer,
      GetOffers.layer,
      StartExtensions.layer,
    ]),
  );
