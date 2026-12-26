/** The field in which staff choose a customer: they type a part of the name, and take one of those who match. */
import { Array, Layer, Option, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Lookup, type Offer } from "#components/Lookup";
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
export const customerQueries = Layer.mergeAll(FindCustomers.layer, GetCustomerCard.layer);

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

/** Whoever gives something to another customer, who has to have the same currency. */
type Giver = Pick<CustomerCard, "currency" | "id">;

/** Who cannot take what is given stands there all the same, with the currency if it is another one. */
const offerOf =
  (giver: Giver | undefined) =>
  ({ company, currency, email, id, name }: CustomerCard): Offer => {
    const isForeign = giver !== undefined && currency.code !== giver.currency.code;
    return {
      value: id,
      label: name,
      detail: pipe(
        [company, email, isForeign ? currency.code : ""],
        Array.filter(String.isNonEmpty),
        Array.join(" · "),
      ),
      disabled: isForeign || id === giver?.id,
    };
  };

/** What the field offers: whoever was found for the text, or the one who is chosen as long as nobody types. */
const offering = (
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  search: string,
  {
    card,
    found,
  }: {
    readonly card: AsyncResult.AsyncResult<CustomerCard, unknown>;
    readonly found: AsyncResult.AsyncResult<ReadonlyArray<CustomerCard>, unknown>;
  },
  giver?: Giver,
) => {
  const own = texts.sales.customerField;
  return {
    found: Array.map(
      search === ""
        ? Option.toArray(AsyncResult.value(card))
        : Option.getOrElse(AsyncResult.value(found), Array.empty<CustomerCard>),
      offerOf(giver),
    ),
    empty: search === "" ? own.hint : found.waiting ? words.messages.common.loading : own.nobody,
  };
};

/** The field on its own, where a way begins with a customer or goes on with another one. */
export const WhichCustomer = Html.component({
  name: "WhichCustomer",
  props: Schema.Struct({ chosen: Schema.optionalKey(CustomerId) }),
  model: Schema.Struct({ search: Schema.String }),
  message: UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Picked: { value: Schema.String } }),
  events: UiSchema.TaggedEnum({ Picked: { id: CustomerId } }),
  reads: { words: Words, texts: Texts },
}).make({
  init: () => ({ search: "" }),
  update: {
    Typed: (_, { text }) => ({ search: String.trim(text) }),
    Picked: ($, { value }) =>
      Option.match(decode(value), {
        onNone: () => $.model,
        onSome: (id) => $.set({ search: "" }).emit({ _tag: "Picked", id }),
      }),
  },
  view: (h, { search }) => {
    const { texts } = h.reads;
    const { chosen } = h.props;
    return CustomerCards(h, {
      props: { chosen: chosen ?? "", search },
      view: (cards) => {
        const { empty, found } = offering(h.reads, search, cards);
        return Lookup(h, {
          props: {
            about: {
              id: h.id("customer"),
              label: texts.titles.Customer,
              isRequired: true,
            },
            options: found,
            value: chosen ?? null,
            empty,
          },
          onEmit: {
            Typed: ({ text }) => ({ _tag: "Typed", text }),
            Picked: ({ value }) => ({ _tag: "Picked", value }),
          },
        });
      },
    });
  },
});

/** The field for a part of a form that holds the ID of a customer. */
export const CustomerField = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  cell: Form.Cell<string, Whole>,
  /** With a `giver`, only others with the same currency can be chosen. */
  { giver, ...options }: Fields.Labelled & { readonly giver?: Giver },
) => {
  const fields = Fields.of(h, words, form);
  const search = String.trim(fields.looking(cell));
  return CustomerCards(h, {
    key: cell.path,
    props: { chosen: cell.value, search },
    view: (cards) =>
      fields.lookup(cell, {
        ...options,
        ...offering({ texts, words }, search, cards, giver),
      }),
  });
};
