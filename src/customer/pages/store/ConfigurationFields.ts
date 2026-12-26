/** What there is to choose for a product, part by part, with what each choice costs and what all of them come to. */
import { Array, Option, pipe, Result, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { rangeText } from "#components/Choices";
import { Segments } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Arriving, Loaded } from "#components/Loaded";
import { OfferedUse } from "#components/Metering";
import { foreign } from "#components/Prose";
import { RadioBoxes } from "#components/RadioBoxes";
import { Outcome, Wrong } from "#components/Submission";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { KeptDomain } from "#domain/Cart";
import * as Cycle from "#domain/Cycle";
import { WantedDomain } from "#domain/DomainIdeas";
import type { StockWaitId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import type { FoundDomain, Look, Offer, StoreProduct } from "#domain/Store";
import { chosenOf, longestAddress, shortestAddress } from "#domain/TemporaryAddress";
import type { HostName } from "#domain/Text";

import { Availability } from "./Availability.ts";
import { inCycle, mostServers, pricedOf, type Written } from "./Configuration.ts";
import { Directions } from "./Directions.ts";
import { canOrder, Extensions, extraFields, Finds, TermFields } from "./Domains.ts";
import { FirstYear } from "./FirstYear.ts";
import { linesOf } from "./Lines.ts";
import { OrderPart } from "./OrderPart.ts";
import { OrderSum } from "./OrderSum.ts";
import { Price } from "./Price.ts";
import { refusalOf, wholePrice } from "./Quoted.ts";
import { priceOf, type StoreTexts } from "./Shelf.ts";
import { isStuck, RegistryRecord, TransferChecks } from "./TransferChecks.ts";

/** What every part of a configuration is made from. */
interface Context {
  readonly words: Wording;
  readonly texts: StoreTexts;
  readonly look: Look;
  readonly product: StoreProduct;
  /** The domains that are in the cart already. */
  readonly domains: ReadonlyArray<KeptDomain>;
}

interface OrderedContext<M> extends Context {
  /** The wait at whose end the product was kept, if it was sold out. */
  readonly waitId: StockWaitId | null;
  readonly referral: Parameters<typeof OrderSum<M, []>>[3]["referral"];
  /** Whether the costs of the first year are told in front of the page, and where they are. */
  readonly year: { readonly isOpen: boolean; readonly href: string };
}

/** What a choice costs, and what it costs once. */
const costOf = (
  words: Wording,
  texts: StoreTexts,
  currency: Currency,
  { cycle, price, setupFee }: Offer,
): ReadonlyArray<string> => [
  ...(price > 0 ? [priceOf(words, texts, currency, { cycle, price })] : []),
  ...(setupFee > 0 ? [texts.setup(words.format.money({ amount: setupFee, currency }))] : []),
];

type OptionOf = StoreProduct["options"][number];

/** So many are seen all at once. Of more there is a list. */
const seen = 8;

/** What an option adds to the price in a cycle, if anything. What is paid again and again is told by the month. */
const addedBy = (
  { product: { currency }, texts, words }: Context,
  cycle: Cycle.Cycle,
  { offers }: Pick<OptionOf["values"][number], "offers">,
): string =>
  pipe(
    Array.findFirst(offers, (offer) => offer.cycle === cycle),
    Option.map((offer) =>
      Cycle.isRecurring(cycle)
        ? { ...offer, cycle: "monthly" as const, price: Amount.scale(offer.price, 1, Cycle.monthsOf(cycle)) }
        : offer,
    ),
    Option.match({ onNone: () => [], onSome: (offer) => costOf(words, texts, currency, offer) }),
    words.format.list,
  );

/** What there are few of, such as systems, all of which are seen. */
const OptionPart = <M, Whole extends object>(
  h: Html.H<M>,
  context: Context,
  fields: Fields.Fields<M, Whole>,
  written: Form.Cell<Written, Whole>,
  { id, name, values }: OptionOf,
) => {
  const { words } = context;
  const { cycle } = written.value;
  const cell = Form.at(Form.at(Form.at(written, "options"), id), "value");
  return OrderPart(
    h,
    { title: name.text, lang: foreign(words, name) },
    fields.drawn(cell, (within, tell) =>
      RadioBoxes(within, {
        label: name.text,
        name: cell.path,
        isPaired: true,
        options: Array.map(values, (value) => ({
          value: value.id,
          label: value.name.text,
          lang: foreign(words, value.name),
          end: addedBy(context, cycle, value),
        })),
        value: cell.value,
        onPick: (picked) => tell(cell.set(picked)),
      }),
    ),
  );
};

const OptionField = <M, Whole extends object>(
  context: Context,
  fields: Fields.Fields<M, Whole>,
  written: Form.Cell<Written, Whole>,
  { id, kind, name, unit, values, ...range }: OptionOf,
) => {
  const { texts, words } = context;
  const { cycle } = written.value;
  const setting = Form.at(Form.at(written, "options"), id);
  const labelled = ({ text }: OptionOf["name"], value: OptionOf["values"][number]): string => {
    const added = addedBy(context, cycle, value);
    return added === "" ? text : texts.plus(text, added);
  };
  if (kind === "select") {
    return fields.select(Form.at(setting, "value"), {
      label: name.text,
      options: Array.map(values, (value) => ({ value: value.id, label: labelled(value.name, value) })),
    });
  }
  const quantity = Form.at(setting, "quantity");
  // Its only value has no name of its own.
  return kind === "toggle"
    ? fields.checkbox(
        { path: quantity.path, value: quantity.value > 0, set: (isOn) => quantity.set(isOn ? 1 : 0) },
        { label: name.text, end: addedBy(context, cycle, values[0]) },
      )
    : fields.integer(quantity, {
        label: labelled(name, values[0]),
        hint: rangeText(words, range),
        unit: unit?.text,
      });
};

/** Whether it can be looked for already, which the first letters of a name cannot always. */
const isWanted = (name: string): boolean => Option.isSome(Schema.decodeOption(WantedDomain)(name));

type DomainWritten = NonNullable<Written["domain"]>;

/** Another way to come by a domain. What is new has to be found first, and any other name is known. */
const from = (domain: DomainWritten, source: DomainWritten["source"]): DomainWritten => ({
  ...domain,
  source,
  ...(source === "register" ? { name: "", wanted: domain.wanted === "" ? domain.name : domain.wanted } : {}),
  // What is below a name of the operator is nothing that anybody could bring along.
  ...(source === "temporary" || domain.source === "temporary" ? { name: "" } : {}),
});

/** What was found for a name, one of which is taken for the product. One that somebody has may be theirs. */
const Found = <M, Whole extends object>(
  h: Html.H<M>,
  { look, product: { sources }, texts, words }: Context,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<DomainWritten, Whole>,
) => {
  const { domain } = texts;
  const { format } = words;
  const { name, wanted } = cell.value;
  const taking = (label: string, next: Partial<DomainWritten>, isOff = false) =>
    form.changes(Button(h, { label, isOff }), cell.set({ ...cell.value, ...next }));
  const action = (found: FoundDomain) => {
    const host = format.host(found.name);
    if (canOrder(found)) return taking(host === name ? domain.chosen : domain.take, { name: host }, host === name);
    return found.state === "taken" && Array.contains(sources, "transfer")
      ? taking(domain.bring, { source: "transfer", name: host })
      : null;
  };
  return Availability(h, {
    props: { name: wanted, look },
    view: (found) => h.div(Loaded(h, words, found, (finds) => Finds(h, words, texts, finds, { action }))),
  });
};

/** An address below a name of the operator, of which only the beginning is chosen. */
const AddressField = <M, Whole extends object>(
  { texts: { domain }, words: { format } }: Context,
  fields: Fields.Fields<M, Whole>,
  { path, set, value }: Form.Cell<string, Whole>,
  under: HostName,
) =>
  fields.text(
    {
      path,
      value: chosenOf(value, under),
      set: (part) => set(part === "" ? "" : `${String.toLowerCase(part)}.${under}`),
    },
    {
      label: domain.sources.temporary,
      hint: domain.temporaryHint(format.number(shortestAddress), format.number(longestAddress)),
      unit: `.${under}`,
    },
  );

const DomainPart = <M, Whole extends object>(
  h: Html.H<M>,
  context: Context,
  fields: Fields.Fields<M, Whole>,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<DomainWritten, Whole>,
) => {
  const { domains, look, product, texts, words } = context;
  const { domain } = texts;
  const { source } = cell.value;
  const { sources, temporaryUnder } = product;
  const way = Form.at(cell, "source");
  const isOnly = Array.isReadonlyArrayEmpty(Array.drop(sources, 1));
  const address =
    source === "temporary" && temporaryUnder !== null
      ? AddressField(context, fields, Form.at(cell, "name"), temporaryUnder)
      : null;
  if (isOnly && address !== null) {
    return OrderPart(h, { title: domain.sources.temporary }, h.div.class("unlabelled").children(address));
  }
  return OrderPart(
    h,
    { title: domain.title },
    // Where there is only one way to come by it, there is nothing to choose.
    isOnly
      ? h.p(domain.sources[source])
      : fields.drawn(way, (within, tell) =>
          Segments(within, {
            label: domain.source,
            name: way.path,
            options: Array.map(sources, (value) => ({ value, label: domain.sources[value] })),
            value: source,
            onPick: (picked) => tell(cell.set(from(cell.value, picked))),
          }),
        ),
    source === "own" &&
      Array.isReadonlyArrayNonEmpty(domains) &&
      h.p.class("row").children(
        h.span.class("faint").children(domain.fromCart),
        ...Array.map(domains, (one) => {
          const name = words.format.host(one.name);
          return h.span.key(one.name).children(fields.changes(name, cell.set({ ...cell.value, name })));
        }),
      ),
    source === "register"
      ? fields.text(Form.at(cell, "wanted"), {
          label: domain.wanted,
          type: "search",
          isDemanded: true,
          // What is ordered is one of those that were found.
          wrong: form.problem(Form.at(cell, "name").path),
        })
      : (address ?? fields.text(Form.at(cell, "name"), { label: domain.name, hint: domain.nameHint })),
    source === "register" && isWanted(cell.value.wanted) && Found(h, context, form, cell),
    source === "own" &&
      // One that is ordered as well leads to the product by itself.
      !Array.some(domains, ({ name }) => name === cell.value.name) &&
      Directions(h, { key: "directions", props: { productId: product.id, name: cell.value.name } }),
    source === "transfer" &&
      RegistryRecord(h, {
        key: "checks",
        props: { name: cell.value.name },
        view: (found) =>
          h.div
            .attr("aria-live", "polite")
            .children(found.waiting ? Arriving(h, words) : TransferChecks(h, words, texts, found, cell.value.years)),
      }),
    (source === "register" || source === "transfer") &&
      TermFields(h, words, texts, fields, look, {
        kind: source,
        name: cell.value.name,
        years: null,
        authCode: Form.at(cell, "authCode"),
        language: Form.at(cell, "language"),
      }),
  );
};

/** What the servers are called. Each line is one of them, unless only one can be ordered at a time. */
const HostPart = <M, Whole extends object>(
  h: Html.H<M>,
  { product: { quantities }, texts: { domain }, words: { format } }: Context,
  fields: Fields.Fields<M, Whole>,
  { path, set, value }: Form.Cell<ReadonlyArray<string>, Whole>,
) =>
  OrderPart(
    h,
    { title: domain.hostname },
    h.div
      .class("unlabelled", "code")
      .children(
        quantities === "several"
          ? fields.lines(
              { path, set, value },
              { label: domain.hostname, hint: domain.hostnamesHint(format.number(mostServers)) },
            )
          : fields.text(
              { path: `${path}.0`, value: value[0] ?? "", set: (host) => set([host]) },
              { label: domain.hostname, hint: domain.hostnameHint },
            ),
      ),
  );

/** How they get into a server. The password is made by wsctl, and stands on the page of the service. */
const SignInPart = <M, Whole extends object>(
  h: Html.H<M>,
  { texts: { signIn: own }, words }: Context,
  form: Fields.Parts<Whole>,
  { path, set, value }: Form.Cell<string | null, Whole>,
) => {
  const { messages } = words;
  return OrderPart(
    h,
    { title: own.title },
    Fields.of(h, words, form).drawn({ path: `${path}-way`, value, set }, (within, tell) =>
      RadioBoxes(within, {
        label: own.title,
        name: `${path}-way`,
        options: [
          {
            value: "key",
            label: messages.machine.sshKey,
            needs: within.div
              .class("code")
              .children(
                Fields.of(within, words, form).text(
                  { path, value: value ?? "", set },
                  { label: own.publicKey, hint: own.publicKeyHint },
                ),
              ),
          },
          { value: "password", label: own.password },
        ],
        value: value === null ? "password" : "key",
        onPick: (way) => tell(set(way === "key" ? "" : null)),
      }),
    ),
  );
};

/** How often it is paid, with what a month of it comes to. */
const TermPart = <M, Whole extends object>(
  h: Html.H<M>,
  { product, texts, words }: Context,
  fields: Fields.Fields<M, Whole>,
  whole: Form.Cell<Written, Whole>,
) => {
  const { value: written } = whole;
  const { currency, offers } = product;
  const { format, messages } = words;
  const money = (amount: Amount.Amount) => format.money({ amount, currency });
  return OrderPart(
    h,
    { title: texts.billed },
    fields.drawn(Form.at(whole, "cycle"), (within, tell) =>
      RadioBoxes(within, {
        label: texts.billed,
        name: Form.at(whole, "cycle").path,
        options: Array.map(offers, ({ cycle, price, setupFee }) => ({
          value: cycle,
          label: messages.vocabulary.cycle[cycle],
          about: [
            ...(Cycle.isRecurring(cycle) && Cycle.monthsOf(cycle) > 1 && price > 0
              ? [texts.price.monthly(money(Amount.scale(price, 1, Cycle.monthsOf(cycle))))]
              : []),
            ...(setupFee > 0 ? [texts.setupFee(money(setupFee))] : []),
          ],
          end: money(price),
        })),
        value: written.cycle,
        onPick: (picked) => tell(whole.set(inCycle(written, product, picked))),
      }),
    ),
  );
};

type AddonOf = StoreProduct["addons"][number];

const AddonField = <M, Whole extends object>(
  { product: { currency }, texts, words }: Context,
  fields: Fields.Fields<M, Whole>,
  written: Form.Cell<Written, Whole>,
  { description, id, name, quantities }: AddonOf,
  offer: Offer,
) => {
  const count = Form.at(Form.at(written, "addons"), id);
  const cost = costOf(words, texts, currency, offer);
  const price = Array.isReadonlyArrayEmpty(cost)
    ? priceOf(words, texts, currency, { cycle: "free", price: offer.price })
    : words.format.list(cost);
  return quantities === "one"
    ? fields.checkbox(
        { path: count.path, value: count.value > 0, set: (isOn) => count.set(isOn ? 1 : 0) },
        { label: name.text, hint: description.text === "" ? undefined : description.text, end: price },
      )
    : fields.integer(count, { label: name.text, hint: price });
};

/** Another cycle to compare the chosen one with: a year, or the shortest for whoever has chosen that. */
const otherOf = (offers: ReadonlyArray<Offer>, chosen: Cycle.Cycle): Option.Option<Cycle.Cycle> => {
  const others = Array.filter(
    Array.map(offers, ({ cycle }) => cycle),
    (cycle) => cycle !== chosen && Cycle.isRecurring(cycle),
  );
  return Option.orElse(
    Array.findFirst(others, (cycle) => cycle === "annually"),
    () => Array.head(others),
  );
};

/** What the configuration comes to, and what leads on with it. */
const Coming = <M>(
  h: Html.H<M>,
  { look, product, referral, texts, waitId, words, year }: OrderedContext<M>,
  form: Fields.Parts<Written>,
) => {
  const { value: written } = form.whole;
  const { domain } = written;
  const priced = (one: Written) => Option.getOrNull(pricedOf(one, { productId: product.id, waitId }));
  return Price(h, {
    props: { cart: priced(written), look },
    view: (quoted) => {
      const quote = wholePrice(quoted);
      const other = Option.getOrNull(otherOf(product.offers, written.cycle));
      const refusal = Option.getOrNull(refusalOf(words, quoted));
      const isPending = form.submission._tag === "Pending";
      return OrderSum(
        h,
        words,
        texts,
        {
          quote,
          lines: quote === null ? [] : linesOf(words, quote),
          isWaiting: quoted.waiting,
          referral,
          toYear: year.href,
        },
        // What came of pressing the button says the same as the price, and more.
        form.submission._tag === "Failed" ? Outcome(h, words, form.submission) : refusal !== null && Wrong(h, refusal),
        RegistryRecord(h, {
          key: "ways",
          props: { name: domain?.source === "transfer" ? domain.name : null },
          view: (found) => {
            const isOff = isStuck(found, words.today);
            return h.div
              .class("order-ways")
              .children(
                Button(h, { label: texts.cart.checkOut, look: "main", type: "submit", isBusy: isPending, isOff }),
                form.sends(Button(h, { label: texts.put, isBusy: isPending, isOff }), { ...written, leadsTo: "cart" }),
              );
          },
        }),
        Front(h, {
          props: { title: year.isOpen && quote !== null ? texts.year.title : null, name: "price" },
          slots: {
            form: h.div.children(
              year.isOpen &&
                quote !== null &&
                (other === null
                  ? FirstYear(h, words, texts, [{ cycle: written.cycle, quote }])
                  : Price(h, {
                      key: other,
                      props: { cart: priced(inCycle(written, product, other)), look },
                      view: (compared) =>
                        FirstYear(h, words, texts, [
                          { cycle: written.cycle, quote },
                          ...(AsyncResult.isSuccess(compared) ? [{ cycle: other, quote: compared.value }] : []),
                        ]),
                    })),
            ),
          },
        }),
      );
    },
  });
};

/** Everything that can be chosen, part by part. A form that asks for more than that has it in one of its cells. */
export const ChoiceParts = <M, Whole extends object>(
  h: Html.H<M>,
  context: Context,
  form: Fields.Parts<Whole>,
  written: Form.Cell<Written, Whole>,
) => {
  const { look, product, texts, words } = context;
  const { addons, currency, offers, options, quantities, usage } = product;
  const fields = Fields.of(h, words, form);
  const { cycle } = written.value;

  const [others, few] = Array.partition(options, (option) =>
    option.kind === "select" && option.values.length <= seen ? Result.fail(option) : Result.succeed(option),
  );
  const [filled, switched] = Array.partition(others, (option) =>
    option.kind === "toggle" ? Result.succeed(option) : Result.fail(option),
  );
  const hosts = Form.at(written, "hosts");
  const sshKey = Form.at(written, "sshKey");
  // As many servers are ordered as names are given.
  const hasCount = quantities === "scaling" || (quantities === "several" && hosts.value === null);
  const offered = Array.flatMap(addons, (addon) =>
    Option.match(
      Array.findFirst(addon.offers, (offer) => offer.with === cycle),
      { onNone: () => [], onSome: (offer) => [{ addon, offer }] },
    ),
  );
  const domainCell = Form.at(written, "domain");
  const { value: domain } = domainCell;
  const naming = domain === null ? null : { ...domainCell, value: domain };
  const Addons = <T extends View.Content<M, any>>(ticks: ReadonlyArray<T>) =>
    Array.isReadonlyArrayEmpty([...offered, ...ticks])
      ? h.div()
      : OrderPart(
          h,
          { title: texts.addons },
          h.div
            .class("order-ticks")
            .children(
              ...Array.map(offered, ({ addon, offer }) =>
                h.div.key(addon.id).children(AddonField(context, fields, written, addon, offer)),
              ),
              ...ticks,
            ),
        );
  return [
    naming !== null && DomainPart(h, context, fields, form, naming),
    ...Array.map(few, (option) =>
      h.div
        .key(option.id)
        .class("as-is")
        .children(OptionPart(h, context, fields, written, option)),
    ),
    (hasCount || Array.isReadonlyArrayNonEmpty(others)) &&
      OrderPart(
        h,
        { title: texts.specifications },
        (hasCount || Array.isReadonlyArrayNonEmpty(filled)) &&
          h.div
            .class("columns columns-s")
            .children(
              hasCount && fields.integer(Form.at(written, "quantity"), { label: words.messages.document.quantity }),
              ...Array.map(filled, (option) =>
                h.div.key(option.id).children(OptionField(context, fields, written, option)),
              ),
            ),
        Array.isReadonlyArrayNonEmpty(switched) &&
          h.div
            .class("order-ticks")
            .children(
              ...Array.map(switched, (option) =>
                h.div.key(option.id).children(OptionField(context, fields, written, option)),
              ),
            ),
      ),
    hosts.value !== null && HostPart(h, context, fields, { ...hosts, value: hosts.value }),
    product.takesKey && SignInPart(h, context, form, sshKey),
    // Where there is only one way to pay, there is nothing to choose.
    Array.isReadonlyArrayNonEmpty(Array.drop(offers, 1)) && TermPart(h, context, fields, written),
    naming !== null && (naming.value.source === "register" || naming.value.source === "transfer")
      ? Extensions(h, {
          key: "extras",
          props: { look },
          view: (list) =>
            Addons(
              extraFields(h, words, texts, fields, list, {
                name: naming.value.name,
                extras: Form.at(naming, "extras"),
              }),
            ),
        })
      : Addons([]),
    Array.isReadonlyArrayNonEmpty(usage) && OfferedUse(h, words, currency, usage),
  ] as const;
};

export const ConfigurationFields = <M>(h: Html.H<M>, context: OrderedContext<M>, form: Fields.Parts<Written>) =>
  Fields.of(h, context.words, form).beside(
    h.div.class("stack stack-l").children(...ChoiceParts(h, context, form, form.whole)),
    Coming(h, context, form),
  );
