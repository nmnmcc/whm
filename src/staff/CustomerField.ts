/** The field in which staff choose a customer: they type a part of the name, and take one of those who match. */
import { Array, Layer, Option, pipe, Schema, String } from "effect";
import { UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import type { Wording } from "#components/Words";
import type { CustomerCard } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "./Client.ts";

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

const Message = UiSchema.TaggedEnum({ Typed: { search: Schema.String }, Switched: {}, Focused: {} });

const Search = Html.ref("Search", "input");
const Again = Html.ref("Again", "button");

const CustomerSearch = Html.component({
  name: "CustomerSearch",
  props: Schema.Struct({ chosen: Schema.String }),
  model: Schema.Struct({ search: Schema.String }),
  message: Message,
  queries: {
    card: { query: GetCustomerCard, args: ({ props: { chosen } }) => cardOf(chosen) },
    found: {
      query: FindCustomers,
      args: ({ model: { search } }) => (String.trim(search) === "" ? undefined : { query: { search } }),
      debounce: "250 millis",
    },
  },
}).make({
  init: () => ({ search: "" }),
  onPropsChange: ({ chosen }, previous) => (chosen === previous.chosen ? undefined : Message.Switched()),
  update: {
    Typed: (_, { search }) => ({ search }),
    // The button that was pressed is gone, and the focus goes to what stands in its place.
    Switched: ($) => {
      const next =
        $.props.chosen === ""
          ? HtmlCommand.focus(Search, () => Message.Focused())
          : HtmlCommand.focus(Again, () => Message.Focused());
      return $.set({ search: "" }).run(next);
    },
    Focused: ($) => $.model,
  },
  parts: (p, { search }) => ({
    card: p.queries.card,
    found: p.queries.found,
    isLooking: String.trim(search) !== "",
    search: p.part("input", (b) =>
      b
        .ref(Search)
        .value(search)
        .on("input", ({ value }) => Message.Typed({ search: value })),
    ),
    again: p.part("button", (b) => b.ref(Again)),
  }),
});

/** What tells customers of the same name apart. */
const detailsOf = ({ company, email }: CustomerCard): string =>
  pipe([company, email], Array.filter(String.isNonEmpty), Array.join(" · "));

/** The field for a part of a form that holds the ID of a customer. */
export const CustomerField = <M, Whole extends object>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  cell: Form.Cell<string, Whole>,
  options: Fields.Labelled,
) => {
  const own = texts.sales.customerField;
  const { custom } = Fields.of(h, words, form);
  return CustomerSearch(h, {
    props: { chosen: cell.value },
    view: ({ again, card, found, isLooking, search }) =>
      cell.value === ""
        ? custom(cell, "", { hint: own.hint, ...options }, (attributes) =>
            h.div.class("stack").children(
              // Enter would send the form around it, which is never ready as long as nobody is chosen.
              search(h.input.attrs({ ...attributes, type: "search", autocomplete: "off", form: "" })),
              h.div.attr("role", "status").children(
                isLooking &&
                  Loaded(h, words, found, (customers) =>
                    Array.isReadonlyArrayEmpty(customers)
                      ? h.p.class("faint").children(own.nobody)
                      : h.ul
                          .class("card stack choices")
                          .attr("aria-label", own.found)
                          .children(
                            ...Array.map(customers, (customer) =>
                              h.li
                                .key(customer.id)
                                .children(
                                  form
                                    .changes(h.button.class("button button-plain"), cell.set(customer.id))
                                    .children(customer.name),
                                  h.div.class("faint small").children(detailsOf(customer)),
                                ),
                            ),
                          ),
                  ),
              ),
            ),
          )
        : h.fieldset.class("field").children(
            h.legend(options.label),
            h.div.class("row-apart").children(
              Loaded(h, words, card, (customer) =>
                h.div(h.div(customer.name), h.div.class("faint small").children(detailsOf(customer))),
              ),
              form.changes(again(h.button.class("button")), cell.set("")).children(own.again),
            ),
          ),
  });
};
