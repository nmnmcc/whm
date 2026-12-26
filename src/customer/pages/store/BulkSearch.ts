/** Finds many domains at once, of a list that somebody writes or pastes, and orders those that can be had. */
import { Array, Effect, Option, Order, pipe, Record, Result, Schema, Stream, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";

import { Button } from "#components/Button";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Path } from "#components/Place";
import { Head } from "#components/Record";
import { Empty, Status } from "#components/Show";
import { Outcome, Submit } from "#components/Submission";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { KeptDomain, Years } from "#domain/Cart";
import { mostListed, namesIn, withoutNames } from "#domain/DomainList";
import type { Currency } from "#domain/Money";
import type { FoundDomain, FoundSoFar, StoreExtensions } from "#domain/Store";
import { Extension, HostName } from "#domain/Text";
import { DomainKind } from "#domain/Vocabulary";
import { decimalOf, written } from "#localization/Sheets";

import { Basket, Change, changing, type Contents, empty } from "../../Basket.ts";
import { cartHref, OpenCart } from "../../CartSheet.ts";
import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { canBring, canOrder, nearestTerm, StateCell, usualDomain, yearsIn } from "./Domains.ts";
import { type Line, linesIn } from "./Lines.ts";
import { OrderCard } from "./OrderCard.ts";
import { domainIn, inquiryOf, PriceBasket, type Priced } from "./Priced.ts";
import { FollowNames, ListExtensions, listLookOf, lookOf } from "./Queries.ts";
import type { StoreTexts } from "./Shelf.ts";

const { Checkout, DomainSearch: Here } = Router.navigable(CustomerRoute);

const List = Schema.Struct({
  names: Schema.Array(Schema.String).check(Schema.isMinLength(1), Schema.isMaxLength(mostListed)),
  extension: Extension,
  years: Years,
});

/** Nobody has to be asked whether a list can be looked up. */
export class TakeList extends Command.Service<TakeList>()("customer/TakeList", {
  args: { list: List },
  success: Schema.toType(List),
  error: Failure,
}) {
  static readonly layer = this.toLayer(({ list }) => Effect.succeed(list));
}

const ListForm = Form.make("ListForm", {
  input: List,
  command: TakeList,
  args: (list) => ({ list }),
  isFleeting: true,
});

const Cells = Schema.Array(Schema.Array(Schema.String));

/** Keeps what the page shows as a file, so that nobody is asked once more. */
const Save = Command.make(
  "SaveDomainList",
  { args: { name: Schema.String, rows: Cells, decimal: Schema.String } },
  ({ decimal, name, rows }) =>
    written(Stream.fromIterable(rows), decimal).pipe(
      Stream.map((part) => Uint8Array.from(part)),
      Stream.runCollect,
      Effect.flatMap((parts) => HtmlFiles.download(new File([...parts], name, { type: "text/csv" }))),
      Effect.as(Component.noop),
    ),
);

const Message = UiSchema.TaggedEnum({
  Written: { list: Schema.toType(List) },
  /** These shall not be ordered. All others are, as far as they can be. */
  Left: { names: Schema.Array(HostName) },
  /** Some were taken off the list. */
  Shortened: { names: Schema.String },
  Taken: { domains: Schema.Array(KeptDomain), leadsTo: Schema.Literals(["cart", "checkout"]) },
  Saved: { rows: Cells },
});

type Search = typeof CustomerRoute.cases.DomainSearch.Type.search;

/** What names without an extension get: what somebody chose, or what stands first in the store. */
const endingOf = ({ extension }: Search, { extensions }: StoreExtensions): Option.Option<Extension> =>
  Option.orElse(Option.fromUndefinedOr(extension), () => Option.map(Array.head(extensions), Struct.get("extension")));

/** A name of the list with what can be done with it. */
interface Row {
  readonly found: FoundDomain;
  readonly isAwaited: boolean;
  readonly isInCart: boolean;
  /** Nothing if nobody can have it here, or as long as nobody knows that. */
  readonly wanted: { readonly kind: DomainKind; readonly years: number; readonly price: Amount.Amount } | null;
}

const rowsOf = ({ awaited, domains }: FoundSoFar, { years = 1 }: Search, basket: Contents): ReadonlyArray<Row> =>
  Array.map(domains, (found) => {
    const { extension, name, premium } = found;
    const isAwaited = Array.contains(awaited, name);
    const isInCart = Array.some(basket.domains, (one) => one.name === name);
    const kind = canOrder(found) ? "register" : canBring(found) ? "transfer" : null;
    const term =
      kind === null || extension === null || isAwaited || isInCart
        ? Option.none()
        : premium === null
          ? nearestTerm(extension.prices, kind, years)
          : Option.some({ years: 1, price: premium.register });
    return {
      found,
      isAwaited,
      isInCart,
      wanted: kind === null ? null : Option.getOrNull(Option.map(term, (one) => ({ kind, ...one }))),
    };
  });

const namesOf = (rows: ReadonlyArray<Row>) => Array.map(rows, ({ found: { name } }) => name);

/** Those that are ordered, unless somebody has left them. */
const chosenFrom = (rows: ReadonlyArray<Row>, left: ReadonlyArray<HostName>) =>
  Array.filter(rows, ({ found, wanted }) => wanted !== null && !Array.contains(left, found.name));

const domainsOf = (rows: ReadonlyArray<Row>): ReadonlyArray<KeptDomain> =>
  Array.flatMap(rows, ({ found, wanted }) =>
    wanted === null ? [] : [{ ...usualDomain(found.name, wanted.kind), years: wanted.years }],
  );

/** One line for all that are ordered alike. What cannot be ordered has a line of its own, with the reason. */
const linesFor = (
  words: Wording,
  store: StoreTexts,
  domains: ReadonlyArray<KeptDomain>,
  priced: Priced | null,
): ReadonlyArray<Line> => {
  const quoted = (name: HostName) => Option.flatMap(Option.fromNullOr(priced), (all) => domainIn(all, name));
  const [fine, refused] = Array.partition(domains, (domain) =>
    Option.exists(quoted(domain.name), ({ refusal }) => refusal !== null)
      ? Result.fail(domain)
      : Result.succeed(domain),
  );
  const { format } = words;
  return [
    ...Array.map(
      Record.toEntries(
        Array.groupBy(Array.sortWith(fine, Struct.get("kind"), Order.String), ({ kind, years }) => `${kind} ${years}`),
      ),
      ([key, [first, ...more]]): Line => {
        const all = [first, ...more];
        const lines = Option.all(Array.map(all, ({ name }) => Option.map(quoted(name), Struct.get("lines"))));
        return {
          key,
          name: store.domain.many.kinds[first.kind](format.count(all.length)),
          lang: undefined,
          address: null,
          details: [store.cart.years(format.count(first.years))],
          cycle: "",
          amount:
            priced === null
              ? null
              : Option.getOrNull(
                  Option.map(lines, (those) =>
                    format.money({
                      amount: Amount.sumAll(Array.map(Array.flatten(those), Struct.get("amount"))),
                      currency: priced.quote.currency,
                    }),
                  ),
                ),
          refusal: null,
          removal: null,
        };
      },
    ),
    ...linesIn(words, store, { ...empty, domains: refused }, priced),
  ];
};

export const BulkSearch = Html.component({
  name: "BulkSearch",
  props: Schema.Struct({ route: CustomerRoute.subset(["DomainSearch"]) }),
  model: Schema.Struct({ left: Schema.Array(HostName) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    extensions: { query: ListExtensions, args: ({ reads }) => ({ query: listLookOf(reads.visit.reading) }) },
    found: {
      query: FollowNames,
      dropPrevious: true,
      args: ({ props: { route }, queries, reads }) =>
        pipe(
          AsyncResult.value(queries.extensions),
          Option.flatMap((offered) => endingOf(route.search, offered)),
          Option.map((ending) => Array.take(namesIn(route.search.names ?? "", ending).names, mostListed)),
          Option.filter((names) => Array.isReadonlyArrayNonEmpty(names)),
          Option.map((names) => ({ ...lookOf(reads.visit.reading), names })),
          Option.getOrUndefined,
        ),
    },
    priced: {
      query: PriceBasket,
      args: ({ model: { left }, props: { route }, queries, reads }) =>
        pipe(
          AsyncResult.value(queries.found),
          // The price of all is asked for once, and not anew with each answer.
          Option.filter(({ awaited }) => Array.isReadonlyArrayEmpty(awaited)),
          Option.map((found) => domainsOf(chosenFrom(rowsOf(found, route.search, reads.basket.contents), left))),
          Option.filter((domains) => Array.isReadonlyArrayNonEmpty(domains)),
          Option.flatMapNullishOr((domains) => inquiryOf(reads.visit, { ...empty, domains })),
          Option.getOrUndefined,
        ),
    },
  },
})
  .make({
    init: () => ({ left: [] }),
    update: {
      Written: ($, { list: { extension, names, years } }) =>
        $.run(Here.push({ search: { names: Array.join(names, "\n"), extension, years } }).pipe(Command.asNoop)),
      Left: ($, { names }) => $.set({ left: names }),
      Shortened: ($, { names }) =>
        $.run(Here.push({ search: { ...$.props.route.search, names } }).pipe(Command.asNoop)),
      Taken: ($, { domains, leadsTo }) =>
        $.send(Basket, changing(Change.Added({ items: [], domains }))).run(
          (leadsTo === "cart" ? OpenCart.make() : Checkout.push()).pipe(Command.asNoop),
        ),
      Saved: ($, { rows }) =>
        $.run(Save.make({ name: "domains.csv", rows, decimal: decimalOf($.reads.words.format.locale) })),
    },
    view: (h, { left }) => {
      const { basket, texts, visit, words } = h.reads;
      const { store } = texts;
      const { domain } = store;
      const { many } = domain;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { search } = h.props.route;
      const found = Option.getOrNull(AsyncResult.value(h.queries.found));
      const rows = found === null ? [] : rowsOf(found, search, basket.contents);

      const StateIn = ({ found: one, isAwaited, wanted }: Row) =>
        wanted?.kind === "transfer" ? Status(h, "info", many.transferable) : StateCell(h, words, store, one, isAwaited);

      const saved = ({ decimals }: Currency): ReadonlyArray<ReadonlyArray<string>> => [
        [domain.name, many.deed, domain.state, domain.price],
        ...Array.map(rows, ({ found: one, wanted }) => [
          format.host(one.name),
          wanted === null ? "" : vocabulary.domainKind[wanted.kind],
          wanted?.kind === "transfer" ? many.transferable : domain.states[one.state],
          wanted === null ? "" : String.replace(".", decimalOf(format.locale))(Amount.format(wanted.price, decimals)),
        ]),
      ];

      const Written = ({ extensions }: StoreExtensions, ending: Extension) =>
        ListForm(h, {
          key: "list",
          props: {
            success: null,
            subject: null,
            initial: {
              names: Array.filter(String.split("\n")(search.names ?? ""), String.isNonEmpty),
              extension: ending,
              years: search.years ?? 1,
            },
          },
          onEmit: { Sent: ({ result }) => Message.Written({ list: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const chosen = fields.cell("extension");
            const terms = Option.match(
              Array.findFirst(extensions, (one) => one.extension === chosen.value),
              { onNone: () => [], onSome: ({ prices }) => Array.map(prices, Struct.get("years")) },
            );
            return fields.sheet(
              h.div
                .class("code")
                // No spelling is right for names.
                .attr("spellcheck", "false")
                .children(
                  fields.lines(fields.cell("names"), {
                    label: many.names,
                    hint: many.hint(format.number(mostListed)),
                    rows: 5,
                  }),
                ),
              h.div.class("stack").children(
                fields.select(chosen, {
                  label: many.extension,
                  options: Array.map(extensions, ({ extension }) => ({
                    value: extension,
                    label: format.host(extension),
                  })),
                }),
                fields.select(Form.inNotation(fields.cell("years"), yearsIn), {
                  label: domain.years,
                  options: Array.map(terms, (years) => ({
                    value: `${years}`,
                    label: store.cart.years(format.count(years)),
                  })),
                }),
              ),
              Outcome(h, words, form.submission),
              h.div.class("stack").children(Submit(h, common.search, form.submission, "side")),
            );
          },
        });

      const Listed = ({ currency }: FoundSoFar, ending: Extension) => {
        const chosen = chosenFrom(rows, left);
        return h.div.children(
          Array.isReadonlyArrayNonEmpty(chosen) &&
            h.div
              .key("chosen")
              .class("chosen chosen-above")
              .attrs({ role: "group", "aria-label": common.several.deed })
              .children(
                h.p.attr("role", "status").children(common.several.count(format.number(chosen.length))),
                h.div.class("row").children(
                  ...Array.map(DomainKind.literals, (kind) => {
                    const [those, more] = Array.partition(chosen, (row) =>
                      row.wanted?.kind === kind ? Result.succeed(row) : Result.fail(row),
                    );
                    return (
                      Array.isReadonlyArrayNonEmpty(those) &&
                      Button(h, {
                        label: many.only[kind](format.number(those.length)),
                        onPress: Message.Left({ names: [...left, ...namesOf(more)] }),
                      }).key(kind)
                    );
                  }),
                  Button(h, {
                    label: many.remove,
                    onPress: Message.Shortened({
                      names: withoutNames(search.names ?? "", ending, namesOf(chosen)),
                    }),
                  }).key("remove"),
                ),
              ),
          Table(h, words, {
            rows,
            empty: { add: null },
            key: ({ found: { name } }) => name,
            choosing: {
              chosen,
              name: ({ found: { name } }) => format.host(name),
              isOff: ({ wanted }) => wanted === null,
              onChosen: (some) =>
                Message.Left({
                  names: Array.flatMap(rows, (row) =>
                    row.wanted === null || Array.contains(some, row) ? [] : [row.found.name],
                  ),
                }),
            },
            columns: [
              { name: domain.name, cell: ({ found: { name } }) => h.b(format.host(name)) },
              {
                name: many.deed,
                cell: ({ isInCart, wanted }) =>
                  isInCart
                    ? h.a.attr("href", cartHref).children(store.cart.inside)
                    : wanted === null
                      ? "–"
                      : vocabulary.domainKind[wanted.kind],
              },
              { name: domain.state, cell: StateIn },
              {
                name: domain.price,
                isNumber: true,
                cell: ({ wanted }) => (wanted === null ? "–" : format.money({ amount: wanted.price, currency })),
              },
            ],
          }),
        );
      };

      return Page(h, {
        props: { title: many.title, description: domain.about(visit.site.companyName) },
        view: (page) =>
          h.section.class("stack stack-l").children(
            h.div.class("stack").children(
              Path(h, words, [
                {
                  label: Navigation.nameOf(texts, visit.session, "DomainSearch"),
                  href: CustomerRoute.DomainSearch.href(),
                },
              ]),
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  Button(h, {
                    label: "CSV",
                    icon: "download",
                    ...(found === null || Array.isReadonlyArrayEmpty(rows)
                      ? { isOff: true }
                      : { onPress: Message.Saved({ rows: saved(found.currency) }) }),
                  }),
                ],
              }),
            ),
            Loaded(h, words, h.queries.extensions, (offered) =>
              Option.match(endingOf(search, offered), {
                onNone: () => Empty(h, { text: domain.noExtensions }),
                onSome: (ending) => {
                  const { names, others } = namesIn(search.names ?? "", ending);
                  return h.div.class("form-beside").children(
                    h.div
                      .class("stack stack-l")
                      .children(
                        Written(offered, ending),
                        Array.isReadonlyArrayNonEmpty(others) &&
                          h.p.class("notice notice-warn").children(many.others(format.list(others))),
                        Array.isReadonlyArrayNonEmpty(names) &&
                          Loaded(h, words, h.queries.found, (all) => Listed(all, ending)),
                      ),
                    OrderCard(h, words, store, {
                      currency: offered.currency,
                      domains: domainsOf(chosenFrom(rows, left)),
                      isAwaited: found !== null && Array.isReadonlyArrayNonEmpty(found.awaited),
                      linesOf: (priced) => linesFor(words, store, domainsOf(chosenFrom(rows, left)), priced),
                      onTaken: (leadsTo) => Message.Taken({ domains: domainsOf(chosenFrom(rows, left)), leadsTo }),
                      priced: h.queries.priced,
                    }),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([FollowNames.layer, ListExtensions.layer, PriceBasket.layer, TakeList.layer, OpenCart.layer]),
  );
