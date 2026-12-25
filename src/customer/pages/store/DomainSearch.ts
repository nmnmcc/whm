/** Finds a domain that can still be had, and brings one here that someone has elsewhere. */
import { Array, Match, Option, pipe, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, LinkButton } from "#components/Button";
import { nameLanguages } from "#components/domain/NameLanguages";
import { Filter, FilterChoice } from "#components/Filter";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty } from "#components/Show";
import { Wrong } from "#components/Submission";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { KeptDomain, languageFor } from "#domain/Cart";
import { inPlainLetters, labelOf, nameWith, type WantedDomain as Wish, WantedDomain } from "#domain/DomainIdeas";
import type { Currency } from "#domain/Money";
import * as Problem from "#domain/Problem";
import type { DomainState, FoundDomain, FoundSoFar, StoreExtensions } from "#domain/Store";
import { Extension, HostName, isInternational, likelyLanguage } from "#domain/Text";

import { Basket, Change, changed, changing, empty } from "../../Basket.ts";
import { cartHref, OpenCart } from "../../CartSheet.ts";
import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RecordEntry, TakeName, TransferEntry } from "./DomainEntry.ts";
import { canOrder, Finds, usualDomain } from "./Domains.ts";
import { ExtensionList } from "./ExtensionList.ts";
import { linesIn, Removal } from "./Lines.ts";
import { Due, OrderSum } from "./OrderSum.ts";
import { inquiryOf, PriceBasket, problemOf } from "./Priced.ts";
import { TaxNote } from "./PriceList.ts";
import { FollowDomains, ListExtensions, listLookOf, LookUpDomain, lookOf, SuggestDomains } from "./Queries.ts";
import { SearchForm } from "./SearchForm.ts";
import { Trial } from "./Trial.ts";

const Message = UiSchema.TaggedEnum({
  Chosen: { domain: KeptDomain },
  /** Domains of somebody are to come here, as they said in front of the page. */
  Brought: { domains: Schema.Array(KeptDomain) },
  Removed: { removal: Removal },
  /** All that was chosen goes into the cart. */
  Taken: { leadsTo: Schema.Literals(["cart", "checkout"]) },
  Named: { name: HostName },
});

const { Checkout, DomainSearch: Here, Whois } = Router.navigable(CustomerRoute);

/** The lengths to choose from for the longest names. */
const lengths = [6, 8, 10, 12, 15, 20];

/** The states to choose from. The others say why nobody can have a name here. */
const states = ["available", "premium", "unknown", "taken"] as const satisfies ReadonlyArray<DomainState>;

const decode = Schema.decodeUnknownResult(WantedDomain, { reportInput: true });
const wishOf = (name: string | undefined): Option.Option<Wish> => Result.getSuccess(decode(name));

/** A name for what is wanted. Its extension says nothing of the letters before it. */
const nameFor = (wanted: Wish) => nameWith(wanted, Extension.make(".com"));

/** Whether a name has other letters than a to z, so that registries know it by another one. */
const isCoded = (wanted: Wish): boolean => Option.exists(nameFor(wanted), isInternational);

type Search = typeof CustomerRoute.cases.DomainSearch.Type.search;

/** What a search is narrowed down to. The length says little of a name that is written in another way. */
const narrowed = (search: Search, wanted: Wish) =>
  isCoded(wanted) ? Struct.pick(search, ["extension"]) : Struct.pick(search, ["extension", "longest"]);

const after = (chosen: ReadonlyArray<KeptDomain>, change: Change) =>
  changed({ ...empty, domains: chosen }, change, []).domains;

export const DomainSearch = Html.component({
  name: "DomainSearch",
  props: Schema.Struct({ route: CustomerRoute.subset(["DomainSearch"]) }),
  // What was chosen here and is in the cart only once somebody wants it to be.
  model: Schema.Struct({ chosen: Schema.Array(KeptDomain) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  // What was found for another search never stands beside what is found for this one.
  queries: {
    found: {
      query: FollowDomains,
      dropPrevious: true,
      args: ({ props: { route }, reads }) =>
        pipe(
          wishOf(route.search.name),
          Option.map((wanted) => ({ ...lookOf(reads.visit.reading), wanted, ...narrowed(route.search, wanted) })),
          Option.getOrUndefined,
        ),
    },
    plain: {
      query: FollowDomains,
      dropPrevious: true,
      args: ({ props: { route }, reads }) =>
        pipe(
          wishOf(route.search.name),
          Option.flatMap(inPlainLetters),
          Option.map((wanted) => ({ ...lookOf(reads.visit.reading), wanted, ...narrowed(route.search, wanted) })),
          Option.getOrUndefined,
        ),
    },
    ideas: {
      query: SuggestDomains,
      dropPrevious: true,
      args: ({ props: { route }, reads }) =>
        pipe(
          wishOf(route.search.name),
          // The name in the letters a to z is what comes nearest.
          Option.filter((wanted) => Option.isNone(inPlainLetters(wanted))),
          Option.map((wanted) => ({
            query: { ...lookOf(reads.visit.reading), wanted, ...narrowed(route.search, wanted) },
          })),
          Option.getOrUndefined,
        ),
    },
    extensions: { query: ListExtensions, args: ({ reads }) => ({ query: listLookOf(reads.visit.reading) }) },
    priced: {
      query: PriceBasket,
      args: ({ model: { chosen }, reads }) => inquiryOf(reads.visit, { ...empty, domains: chosen }),
    },
  },
})
  .make({
    init: () => ({ chosen: [] }),
    update: {
      Chosen: ($, { domain }) =>
        $.evolve({ chosen: (chosen) => after(chosen, Change.Put({ items: [], domains: [domain] })) }),
      Brought: ($, { domains }) => {
        const { form: _, name, transfer: __, ...search } = $.props.route.search;
        const known = name ?? Option.getOrUndefined(Option.map(Array.head(domains), Struct.get("name")));
        return $.evolve({ chosen: (chosen) => after(chosen, Change.Put({ items: [], domains })) }).run(
          Here.push({ search: { ...search, name: known } }).pipe(Command.asNoop),
        );
      },
      Removed: ($, { removal }) => $.evolve({ chosen: (chosen) => after(chosen, removal.out) }),
      Taken: ($, { leadsTo }) =>
        $.evolve({ chosen: () => [] })
          .send(Basket, changing(Change.Added({ items: [], domains: $.model.chosen })))
          .run((leadsTo === "cart" ? OpenCart.make() : Checkout.push()).pipe(Command.asNoop)),
      Named: ($, { name }) => $.run(Whois.push({ params: { name } }).pipe(Command.asNoop)),
    },
    view: (h, { chosen }) => {
      const { basket, texts, visit, words } = h.reads;
      const { store } = texts;
      const { domain } = store;
      const { format, messages } = words;
      const { common } = messages;
      const look = lookOf(visit.reading);
      const { search } = h.props.route;
      const { category, extension: ending, form: front, language, longest, name = "", state, transfer } = search;

      const read = decode(name);
      /** What is wrong with what was typed, if it cannot be a name. */
      const problem =
        name === ""
          ? undefined
          : pipe(
              Result.getFailure(read),
              Option.flatMap(({ issue }) => Array.head([...Problem.ofIssue(issue).values()])),
              Option.map((one) => Match.valueTags(one, common.problem(format))),
              Option.getOrUndefined,
            );
      const wish = Result.getSuccess(read);

      const action = (found: FoundDomain) => {
        const { extension, name: host, state: now } = found;
        const called = format.host(host);
        if (Array.some(basket.contents.domains, (one) => one.name === host)) {
          return h.a.attr("href", cartHref).children(store.cart.inside);
        }
        if (Array.some(chosen, (one) => one.name === host)) return Button(h, { label: domain.added, isOff: true });
        if (now === "premium" && !canOrder(found))
          return h.a.attr("href", CustomerRoute.NewTicket.href()).children(domain.ask);
        if (canOrder(found)) {
          const wanted = {
            ...usualDomain(host, "register"),
            language: languageFor("register", host, language ?? null),
          };
          return Button(h, { label: domain.add, onPress: Message.Chosen({ domain: wanted }) }).attr(
            "aria-label",
            domain.addOne(called),
          );
        }
        return now === "taken" && extension !== null && Array.some(extension.prices, (price) => price.transfer !== null)
          ? LinkButton(h, {
              label: domain.bring,
              href: CustomerRoute.DomainSearch.href({ search: { ...search, transfer: host } }),
            }).attr("aria-label", domain.bringOne(called))
          : null;
      };

      const Found = (wanted: Wish, { domains, ...found }: Omit<FoundSoFar, "awaited"> & Partial<FoundSoFar>) =>
        Finds(
          h,
          words,
          store,
          {
            ...found,
            domains:
              state === undefined
                ? domains
                : Array.filter(domains, (one) => one.state === state && !Array.contains(found.awaited ?? [], one.name)),
          },
          {
            action,
            more: isCoded(wanted) ? "code" : "renewal",
            recordOf: (host) => CustomerRoute.Whois.href({ params: { name: host } }),
          },
        );

      const endings = Option.match(AsyncResult.value(h.queries.extensions), {
        onNone: () => [],
        onSome: ({ extensions }) => Array.map(extensions, Struct.get("extension")),
      });
      const Narrowed = (wanted: Wish) => {
        const byExtension = FilterChoice({
          label: domain.extension,
          name: "extension",
          value: ending,
          options: Array.map(endings, (extension) => ({ value: extension, label: format.host(extension) })),
        });
        const byState = FilterChoice({
          label: domain.state,
          name: "state",
          value: state,
          options: Array.map(states, (value) => ({ value, label: domain.states[value] })),
        });
        if (!isCoded(wanted)) {
          return Filter(
            h,
            byExtension,
            byState,
            FilterChoice({
              label: domain.length,
              name: "longest",
              value: longest === undefined ? undefined : `${longest}`,
              none: domain.anyLength,
              options: Array.map(lengths, (length) => ({
                value: `${length}`,
                label: domain.upTo(format.count(length)),
              })),
            }),
          );
        }
        const likely = Option.getOrNull(Option.flatMapNullishOr(nameFor(wanted), likelyLanguage));
        return Filter(
          h,
          FilterChoice({
            label: domain.language,
            name: "language",
            value: language,
            none: likely === null ? domain.noLanguage : format.language(likely),
            options: Array.filter(nameLanguages(words), ({ value }) => value !== likely),
          }),
          byExtension,
          byState,
        );
      };

      const Coming = (currency: Currency) => {
        if (Array.isReadonlyArrayEmpty(chosen)) {
          return h.section
            .class("order-sum")
            .attr("aria-label", store.bill.title)
            .children(
              h.h2(store.bill.title),
              Due(h, words, store, { currency, total: Amount.zero }, false),
              Button(h, { label: store.cart.checkOut, look: "main", isOff: true }),
            );
        }
        const { priced } = h.queries;
        const known = Option.getOrNull(AsyncResult.value(priced));
        const contents = { ...empty, domains: chosen };
        const wrong = problemOf(words, contents, priced);
        const isOff =
          wrong !== null || (known !== null && Array.some(known.quote.domains, ({ refusal }) => refusal !== null));
        return OrderSum(
          h,
          words,
          store,
          {
            quote: known?.quote ?? null,
            lines: linesIn(words, store, contents, known),
            onRemove: (removal) => Message.Removed({ removal }),
            isWaiting: priced.waiting,
          },
          wrong !== null && Wrong(h, wrong),
          h.div.class("order-ways").children(
            Button(h, {
              label: store.cart.checkOut,
              look: "main",
              isOff,
              onPress: Message.Taken({ leadsTo: "checkout" }),
            }),
            Button(h, { label: store.put, isOff, onPress: Message.Taken({ leadsTo: "cart" }) }),
          ),
        );
      };

      const Results = (wanted: Wish) =>
        h.div.class("form-beside").children(
          h.div.class("stack stack-l").children(
            Narrowed(wanted),
            Part(
              h,
              { title: labelOf(wanted) },
              h.div
                .attr("aria-live", "polite")
                .children(Loaded(h, words, h.queries.found, (found) => Found(wanted, found))),
            ),
            Option.match(inPlainLetters(wanted), {
              onNone: () =>
                Part(
                  h,
                  { title: domain.similar },
                  Loaded(h, words, h.queries.ideas, (found) => Found(wanted, found)),
                ),
              onSome: (plain) =>
                Part(
                  h,
                  { title: labelOf(plain) },
                  Loaded(h, words, h.queries.plain, (found) => Found(wanted, found)),
                ),
            }),
          ),
          Option.getOrNull(Option.map(AsyncResult.value(h.queries.extensions), ({ currency }) => Coming(currency))),
        );

      const Prices = ({ categories, currency, extensions, taxes }: StoreExtensions) => {
        const listed = (id: typeof category) =>
          Array.filter(extensions, (one) => id === undefined || Array.contains(one.categories, id));
        const shown = listed(category);
        return h.div.class("stack").children(
          Array.isReadonlyArrayNonEmpty(categories) &&
            Views(
              h,
              domain.category,
              Array.map(
                [
                  { id: undefined, text: common.any },
                  ...Array.map(categories, ({ id, name: { text } }) => ({ id, text })),
                ],
                ({ id, text }) => ({
                  label: text,
                  count: format.number(listed(id).length),
                  href: CustomerRoute.DomainSearch.href({ search: id === undefined ? {} : { category: id } }),
                  isCurrent: id === category,
                }),
              ),
            ),
          Array.isReadonlyArrayNonEmpty(shown)
            ? ExtensionList(h, words, store, { currency, extensions: shown })
            : Empty(h, { text: domain.noExtensions }),
          TaxNote(h, words, store, taxes),
        );
      };

      const brought = (from: string) =>
        TransferEntry(h, words, store, { look, name: from, onSent: (domains) => Message.Brought({ domains }) });

      return Page(h, {
        props: {
          title: Navigation.nameOf(texts, visit.session, "DomainSearch"),
          headTitle: texts.titles.DomainSearch,
          description: domain.about(visit.site.companyName),
        },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1.class(Option.isNone(wish) && "display")),
              ...(Option.isNone(wish)
                ? {
                    actions: [
                      LinkButton(h, {
                        label: domain.bring,
                        href: CustomerRoute.DomainSearch.href({ search: { ...search, form: "transfer" } }),
                      }),
                      LinkButton(h, {
                        label: domain.whois,
                        href: CustomerRoute.DomainSearch.href({ search: { ...search, form: "record" } }),
                      }),
                    ],
                  }
                : {}),
            }),
            SearchForm(h, words, texts, {
              name,
              narrowing: Struct.pick(search, ["extension", "longest"]),
              problem,
            }),
            Option.match(wish, {
              onNone: () => Loaded(h, words, h.queries.extensions, Prices),
              onSome: Results,
            }),
            Front(h, {
              props: {
                title: front === "transfer" ? domain.bringTitle : front === "record" ? domain.whois : null,
                name: "form",
              },
              slots: {
                form:
                  front === "transfer"
                    ? brought("")
                    : front === "record"
                      ? RecordEntry(h, words, store, (host) => Message.Named({ name: host }))
                      : null,
              },
            }),
            Front(h, {
              props: { title: transfer === undefined ? null : domain.bringTitle, name: "transfer" },
              slots: { form: transfer === undefined ? null : brought(format.host(transfer)) },
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      FollowDomains.layer,
      SuggestDomains.layer,
      ListExtensions.layer,
      LookUpDomain.layer,
      PriceBasket.layer,
      TakeName.layer,
      Trial.layer,
      OpenCart.layer,
    ]),
  );
