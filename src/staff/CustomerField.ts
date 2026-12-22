/** The field in which staff choose a customer: they type a part of the name, and take one of those who match. */
import { Array, Layer, Option, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Choice, type Offer } from "#components/Choice";
import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { PatchAddress } from "#components/Searching";
import { type Wording, Words } from "#components/Words";
import type { CustomerCard } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "./Client.ts";
import { Texts } from "./Texts.ts";

class FindCustomers extends UiHttpApi.QueryService<FindCustomers>()("staff/FindCustomers", {
  ...queries,
  group: "customers",
  endpoint: "cards",
}) {}
class GetCustomerCard extends UiHttpApi.QueryService<GetCustomerCard>()("staff/GetCustomerCard", {
  ...queries,
  group: "customers",
  endpoint: "card",
}) {}

/** What a page with this field needs besides its own calls. */
export const customerQueries = Layer.mergeAll(FindCustomers.layer, GetCustomerCard.layer, PatchAddress.layer);

/** A form holds an empty text as long as nobody is chosen. */
const decode = Schema.decodeOption(CustomerId);
const cardOf = (chosen: string) => Option.getOrUndefined(Option.map(decode(chosen), (id) => ({ params: { id } })));

/** Who was chosen, for a form that shows more of the customer than the field does, such as the currency. */
export const ChosenCustomer = Html.component({
  name: "ChosenCustomer",
  props: Schema.Struct({ chosen: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { card: { query: GetCustomerCard, args: ({ props: { chosen } }) => cardOf(chosen) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ card: p.queries.card }),
});

const CustomerCards = Html.component({
  name: "CustomerCards",
  props: Schema.Struct({ chosen: Schema.String, search: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    card: { query: GetCustomerCard, args: ({ props: { chosen } }) => cardOf(chosen) },
    found: {
      query: FindCustomers,
      args: ({ props: { search } }) => (String.trim(search) === "" ? undefined : { query: { search } }),
      debounce: "250 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ card: p.queries.card, found: p.queries.found }),
});

const offerOf = ({ company, email, id, name }: CustomerCard): Offer => ({
  value: id,
  label: name,
  detail: pipe([company, email], Array.filter(String.isNonEmpty), Array.join(" · ")),
});

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Picked: { value: Schema.String } });

/** Asks whom a page is about before it goes on. The address says who was chosen, as `customer`. */
export const AskCustomer = Html.component({
  name: "AskCustomer",
  model: Schema.Struct({ search: Schema.String }),
  message: Message,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => ({ search: "" }),
  update: {
    Typed: (_, { text }) => ({ search: String.trim(text) }),
    Picked: ($, { value }) =>
      $.run(PatchAddress.make({ patch: { customer: value }, isStep: true }).pipe(Command.asNoop)),
  },
  view: (h, { search }) => {
    const { texts, words } = h.reads;
    const own = texts.sales.customerField;
    return CustomerCards(h, {
      props: { chosen: "", search },
      view: ({ found }) =>
        h.div.class("form").children(
          Choice(h, {
            props: {
              label: texts.titles.Customer,
              hint: own.hint,
              value: null,
              options: Array.map(Option.getOrElse(AsyncResult.value(found), Array.empty<CustomerCard>), offerOf),
              empty: search === "" ? own.hint : found.waiting ? words.messages.common.loading : own.nobody,
            },
            onEmit: {
              Typed: ({ text }) => Message.Typed({ text }),
              Picked: ({ value }) => Message.Picked({ value }),
            },
          }),
        ),
    });
  },
});

/** The field for a part of a form that holds the ID of a customer. */
export const CustomerField = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  cell: Form.Cell<string, Whole>,
  options: Fields.Labelled,
) => {
  const own = texts.sales.customerField;
  const fields = Fields.of(h, words, form);
  const search = String.trim(fields.looking(cell));
  return CustomerCards(h, {
    props: { chosen: cell.value, search },
    view: ({ card, found }) =>
      fields.lookup(cell, {
        hint: own.hint,
        ...options,
        found: Array.map(
          search === ""
            ? Option.toArray(AsyncResult.value(card))
            : Option.getOrElse(AsyncResult.value(found), Array.empty<CustomerCard>),
          offerOf,
        ),
        empty: search === "" ? own.hint : found.waiting ? words.messages.common.loading : own.nobody,
      }),
  });
};
