/** What there is to choose for a product, in fields that say what each choice costs. */
import { Array, Option, pipe, Record, Schema } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { OfferedUse } from "#components/Metering";
import type { Wording } from "#components/Words";
import type { KeptDomain } from "#domain/Cart";
import type { Cycle } from "#domain/Cycle";
import { WantedDomain } from "#domain/DomainIdeas";
import type { Currency } from "#domain/Money";
import type { Look, Offer, StoreProduct } from "#domain/Store";
import { toAscii } from "#domain/Text";

import { Availability } from "./Availability.ts";
import { pricedOf, type Written } from "./Configuration.ts";
import { canOrder, Finds, TermFields } from "./Domains.ts";
import { Estimate, Price } from "./Price.ts";
import { Described, priceOf, type StoreTexts } from "./Shelf.ts";

interface Context {
  readonly words: Wording;
  readonly texts: StoreTexts;
  readonly look: Look;
  readonly product: StoreProduct;
  /** The domains that are in the cart already. */
  readonly domains: ReadonlyArray<KeptDomain>;
}

/** What a choice adds to the price, if anything. */
const addedBy = (
  { format, ...words }: Wording,
  texts: StoreTexts,
  currency: Currency,
  offer: Option.Option<Offer>,
): ReadonlyArray<string> =>
  Option.match(offer, {
    onNone: () => [],
    onSome: ({ cycle, price, setupFee }) => [
      ...(price > 0 ? [priceOf({ format, ...words }, texts, currency, { cycle, price })] : []),
      ...(setupFee > 0 ? [texts.setup(format.money({ amount: setupFee, currency }))] : []),
    ],
  });

/** How many of something. What can be had once is ticked. */
const CountField = <M>(
  fields: Fields.Fields<M, Written>,
  count: Form.Cell<number, Written>,
  { isSingle, ...labelled }: Fields.Labelled & { readonly isSingle: boolean },
) =>
  isSingle
    ? fields.checkbox({ path: count.path, value: count.value > 0, set: (isOn) => count.set(isOn ? 1 : 0) }, labelled)
    : fields.integer(count, labelled);

type OptionOf = StoreProduct["options"][number];

const OptionField = <M>(
  { product: { currency }, texts, words }: Context,
  fields: Fields.Fields<M, Written>,
  cycle: Cycle,
  { id, kind, maximum, minimum, name, values }: OptionOf,
) => {
  const { format } = words;
  const setting = Form.at(fields.cell("options"), id);
  const labelled = ({ name: called, offers }: Pick<OptionOf["values"][number], "name" | "offers">): string => {
    const added = addedBy(
      words,
      texts,
      currency,
      Array.findFirst(offers, (offer) => offer.cycle === cycle),
    );
    return Array.isReadonlyArrayEmpty(added) ? called.text : texts.plus(called.text, format.list(added));
  };
  if (kind === "select") {
    return fields.select(Form.at(setting, "value"), {
      label: name.text,
      options: Array.map(values, (value) => ({ value: value.id, label: labelled(value) })),
    });
  }
  const quantity = Form.at(setting, "quantity");
  // Its only value has no name of its own.
  const label = labelled({ name, offers: values[0].offers });
  return CountField(fields, quantity, {
    label,
    isSingle: kind === "toggle",
    hint:
      kind === "toggle"
        ? undefined
        : maximum === null
          ? texts.atLeast(format.number(minimum))
          : texts.between(format.number(minimum), format.number(maximum)),
  });
};

/** Whether it can be looked for already, which the first letters of a name cannot always. */
const isWanted = (name: string): boolean => Option.isSome(Schema.decodeOption(WantedDomain)(name));

type DomainWritten = NonNullable<Written["domain"]>;

const DomainFields = <M>(
  h: Html.H<M>,
  { domains, look, product: { sources }, texts, words }: Context,
  fields: Fields.Fields<M, Written>,
  cell: Form.Cell<DomainWritten, Written>,
) => {
  const { domain } = texts;
  const { format } = words;
  const { name, source } = cell.value;
  /** A button that takes another name. */
  const taking = (next: Partial<DomainWritten>, label: string) =>
    fields.changes(label, cell.set({ ...cell.value, ...next }));
  return h.fieldset.class("stack").children(
    h.legend(h.h2(domain.title)),
    Array.isReadonlyArrayNonEmpty(domains) &&
      h.p
        .class("row")
        .children(
          h.span.class("faint").children(domain.fromCart),
          ...Array.map(domains, (one) =>
            h.span
              .key(one.name)
              .children(taking({ source: "own", name: format.host(one.name) }, format.host(one.name))),
          ),
        ),
    // Where there is only one way to come by it, there is nothing to choose.
    Array.isReadonlyArrayEmpty(Array.drop(sources, 1))
      ? h.p(domain.sources[source])
      : fields.radios(Form.at(cell, "source"), {
          label: domain.source,
          options: Array.map(sources, (value) => ({ value, label: domain.sources[value] })),
        }),
    fields.text(Form.at(cell, "name"), { label: domain.name, hint: domain.nameHint }),
    source === "register" &&
      isWanted(name) &&
      Availability(h, {
        props: { name, look },
        view: (found) =>
          h.div(
            Loaded(h, words, found, (finds) =>
              Finds(h, words, texts, finds, (one) =>
                one.name === toAscii(name) || !canOrder(one)
                  ? null
                  : taking({ name: format.host(one.name) }, domain.take),
              ),
            ),
          ),
      }),
    source !== "own" &&
      TermFields(h, words, texts, fields, look, {
        kind: source,
        name,
        years: Form.at(cell, "years"),
        authCode: Form.at(cell, "authCode"),
        extras: Form.at(cell, "extras"),
        language: Form.at(cell, "language"),
      }),
  );
};

/** What each cycle costs. */
const cycleText = (words: Wording, texts: StoreTexts, currency: Currency, offer: Offer): string => {
  const price = priceOf(words, texts, currency, offer);
  return offer.setupFee > 0 ? texts.withSetup(price, words.format.money({ amount: offer.setupFee, currency })) : price;
};

export const ConfigurationFields = <M>(h: Html.H<M>, context: Context, form: Fields.Parts<Written>) => {
  const { look, product, texts, words } = context;
  const { addons, currency, offers, options } = product;
  const { format } = words;
  const { document } = words.messages;
  const fields = Fields.of(h, words, form);
  const { value: written, set } = form.whole;
  const { cycle } = written;

  const addonsIn = (wanted: Cycle) =>
    Array.flatMap(addons, (addon) =>
      pipe(
        Array.findFirst(addon.offers, (offer) => offer.with === wanted),
        Option.match({ onNone: () => [], onSome: (offer) => [{ addon, offer }] }),
      ),
    );
  const extras = addonsIn(cycle);
  const extra = ({ addon: { id, name, quantities }, offer }: (typeof extras)[number]) => {
    const added = addedBy(words, texts, currency, Option.some(offer));
    return CountField(fields, Form.at(fields.cell("addons"), id), {
      label: Array.isReadonlyArrayEmpty(added) ? name.text : texts.plus(name.text, format.list(added)),
      isSingle: quantities === "one",
    });
  };
  const domain = fields.cell("domain");

  const cart = Option.getOrNull(pricedOf(written, product.id));
  return fields.beside(
    h.div.class("stack stack-l").children(
      Described(h, words, texts, product),
      Array.isReadonlyArrayNonEmpty(product.usage) && OfferedUse(h, words, currency, product.usage),
      h.div.class("form").children(
        // Where there is only one way to pay, there is nothing to choose.
        Array.isReadonlyArrayEmpty(Array.drop(offers, 1))
          ? h.p.children(cycleText(words, texts, currency, offers[0]))
          : fields.radios(
              {
                ...fields.cell("cycle"),
                // An add-on that cannot be had in the new cycle goes.
                set: (next: Cycle) =>
                  set({
                    ...written,
                    cycle: next,
                    addons: Record.map(written.addons, (count, id) =>
                      Array.some(addonsIn(next), ({ addon }) => addon.id === id) ? count : 0,
                    ),
                  }),
              },
              {
                label: texts.billed,
                options: Array.map(offers, (offer) => ({
                  value: offer.cycle,
                  label: cycleText(words, texts, currency, offer),
                })),
              },
            ),
        product.quantities !== "one" && fields.integer(fields.cell("quantity"), { label: document.quantity }),
        ...Array.map(options, (option) => h.div.key(option.id).children(OptionField(context, fields, cycle, option))),
        Array.isReadonlyArrayNonEmpty(extras) &&
          fields.group(
            "addons",
            { label: texts.addons },
            h.div.class("stack").children(...Array.map(extras, (one) => h.div.key(one.addon.id).children(extra(one)))),
          ),
        domain.value !== null &&
          (product.naming === "hostname"
            ? fields.text(Form.at({ ...domain, value: domain.value }, "name"), {
                label: texts.domain.hostname,
                hint: texts.domain.hostnameHint,
              })
            : DomainFields(h, context, fields, { ...domain, value: domain.value })),
      ),
    ),
    Price(h, {
      props: { cart, look },
      view: (quoted) => Estimate(h, words, texts, { cart, quoted, submission: form.submission }),
    }),
  );
};
