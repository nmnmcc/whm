/** Domains that are to be ordered: which ones were found, and what there is to choose for each. */
import { Array, Number, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import { nameLanguages } from "#components/domain/NameLanguages";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Status, type Mood } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { KeptDomain, languageFor } from "#domain/Cart";
import type { DomainPrices } from "#domain/Extensions";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import {
  type DomainState,
  type FoundDomain,
  type FoundDomains,
  Look,
  type StoreExtension,
  type StoreExtensions,
} from "#domain/Store";
import { extensionOf, HostName, isInternational, type NameLanguage } from "#domain/Text";
import { DomainExtra, type DomainKind, type ExtensionLabel } from "#domain/Vocabulary";

import { ListExtensions } from "./Queries.ts";
import type { StoreTexts } from "./Shelf.ts";
import { Trial } from "./Trial.ts";

interface Term {
  readonly years: number;
  readonly price: Amount;
}

/** For how long a domain can be had, and at what price. What has no price is not offered. */
const termsOf = (prices: ReadonlyArray<DomainPrices>, kind: DomainKind | "renew"): ReadonlyArray<Term> =>
  Array.flatMap(prices, ({ [kind]: price, years }) => (price === null ? [] : [{ years, price }]));

/** The shortest of them. */
const firstTerm = (prices: ReadonlyArray<DomainPrices>, kind: DomainKind | "renew"): Option.Option<Term> =>
  Array.head(termsOf(prices, kind));

/** Such as "€12.00 for 1 year". */
const termText = ({ format }: Wording, { domain }: StoreTexts, currency: Currency, { price, years }: Term): string =>
  domain.term(format.money({ amount: price, currency }), format.count(years));

const labelMoods: Readonly<Record<ExtensionLabel, Mood>> = { hot: "warn", new: "good", sale: "good" };

/** What draws attention to an extension. */
const LabelBadge = <M>(h: Html.H<M>, { messages: { vocabulary } }: Wording, label: ExtensionLabel | null) =>
  label !== null && Status(h, labelMoods[label], vocabulary.extensionLabel[label]);

/** The same without the time where that is one year, as for most. */
const termPrice = (words: Wording, texts: StoreTexts, currency: Currency, term: Term): string =>
  term.years === 1 ? words.format.money({ amount: term.price, currency }) : termText(words, texts, currency, term);

/** What each extension costs for a year, or for the shortest time that it can be had. */
export const PriceList = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  { currency, extensions }: Pick<StoreExtensions, "currency" | "extensions">,
) => {
  const { domain } = texts;
  const column = (name: string, kind: DomainKind | "renew") => ({
    name,
    cell: ({ prices }: StoreExtension) =>
      Option.match(firstTerm(prices, kind), {
        onNone: () => "–",
        onSome: (term) => termPrice(words, texts, currency, term),
      }),
    isNumber: true,
    // Beside the extension stands what a new domain costs, which is what most look for.
    needsName: kind !== "register",
  });
  return Table(h, words, {
    rows: extensions,
    key: ({ extension }) => extension,
    columns: [
      {
        name: domain.extension,
        cell: ({ extension, label }) =>
          h.span.class("row").children(h.span(words.format.host(extension)), LabelBadge(h, words, label)),
      },
      column(domain.register, "register"),
      column(domain.transfer, "transfer"),
      column(domain.renew, "renew"),
      {
        name: domain.late.title,
        cell: ({ late }) =>
          Array.isReadonlyArrayEmpty(late)
            ? domain.late.none
            : h.div(
                ...Array.map(late, ({ days, fee, stage }) =>
                  h.div
                    .key(stage)
                    .children(
                      fee === 0
                        ? domain.late.usual(words.format.days(days))
                        : domain.late.withFee(words.format.days(days), words.format.money({ amount: fee, currency })),
                    ),
                ),
              ),
      },
    ],
    empty: { text: domain.noExtensions, add: null },
  });
};

const moods: Readonly<Record<DomainState, Mood>> = {
  available: "good",
  premium: "warn",
  taken: "quiet",
  unknown: "quiet",
  not_offered: "quiet",
  misfit: "quiet",
  ascii_only: "quiet",
};

/** States of names that nobody can have here, whatever their registry says. */
const isHindered = (state: DomainState): boolean => state === "misfit" || state === "ascii_only";

/** Whether a name that was found can be put into the cart as a new domain. */
export const canOrder = ({ extension, premium, state }: FoundDomain): boolean =>
  extension !== null &&
  state !== "taken" &&
  !isHindered(state) &&
  (state !== "premium" || premium !== null) &&
  Array.some(extension.prices, ({ register }) => register !== null);

/** What a new domain costs, if somebody can say it. */
export const newPrice = (
  words: Wording,
  texts: StoreTexts,
  currency: Currency,
  { extension, premium, state }: FoundDomain,
): string | null =>
  extension === null || state === "premium" || state === "taken" || isHindered(state)
    ? premium === null
      ? null
      : texts.domain.premiumTerm(
          words.format.money({ amount: premium.register, currency }),
          words.format.money({ amount: premium.renew, currency }),
        )
    : Option.match(firstTerm(extension.prices, "register"), {
        onNone: () => null,
        onSome: (term) => termText(words, texts, currency, term),
      });

/** The same where registration and renewal stand beside each other. What nobody can have has no price. */
const priceIn = (
  words: Wording,
  texts: StoreTexts,
  currency: Currency,
  { extension, premium, state }: FoundDomain,
  kind: "register" | "renew",
): string =>
  premium !== null
    ? words.format.money({ amount: premium[kind], currency })
    : extension === null || state === "premium" || state === "taken" || isHindered(state)
      ? "–"
      : Option.match(firstTerm(extension.prices, kind), {
          onNone: () => "–",
          onSome: (term) => termPrice(words, texts, currency, term),
        });

/** Whether a name can still be had. */
export const StateOf = <M>(h: Html.H<M>, texts: StoreTexts, state: DomainState) =>
  Status(h, moods[state], texts.domain.states[state]);

/** What was found for a name, each with what can be done with it. */
export const Finds = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  { currency, domains }: FoundDomains,
  {
    action,
    isBrief = false,
  }: {
    readonly action: (found: FoundDomain) => C;
    /** Whether something beside it tells what the one that is chosen costs later. */
    readonly isBrief?: boolean;
  },
) =>
  Table(h, words, {
    rows: domains,
    key: ({ name }) => name,
    empty: { add: null },
    isNarrow: isBrief,
    columns: [
      { name: texts.domain.name, cell: ({ name }) => h.b(words.format.host(name)) },
      {
        name: texts.domain.state,
        cell: ({ extension, state }) =>
          h.div(
            h.span
              .class("row")
              .children(
                StateOf(h, texts, state),
                state === "available" && extension !== null && LabelBadge(h, words, extension.label),
              ),
            state === "misfit" &&
              extension !== null &&
              h.div
                .class("faint small")
                .children(
                  texts.domain.lengths(words.format.host(extension.extension), extension.shortest, extension.longest),
                ),
            state === "ascii_only" && h.div.class("faint small").children(words.messages.rule.domain_ascii_only),
          ),
      },
      {
        name: texts.domain.register,
        cell: (found) => priceIn(words, texts, currency, found, "register"),
        isNumber: true,
      },
      ...(isBrief
        ? []
        : [
            {
              name: texts.domain.renew,
              cell: (found: FoundDomain) => priceIn(words, texts, currency, found, "renew"),
              isNumber: true,
            },
          ]),
      { name: null, cell: action, isShort: true },
    ],
  });

/** What the store knows of all extensions, for whatever part of a page needs it. */
export const Extensions = Html.component({
  name: "Extensions",
  props: Schema.Struct({ look: Look }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { list: { query: ListExtensions, args: ({ props: { look } }) => ({ query: look }) } },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries }) => queries.list });

interface Chosen<Whole> {
  readonly kind: DomainKind;
  /** Whether it can only be had year by year. */
  readonly isPremium?: boolean;
  /** As it was typed. */
  readonly name: string;
  /** Nothing where they are chosen beside the form. */
  readonly years: Form.Cell<number, Whole> | null;
  readonly authCode: Form.Cell<string | null, Whole>;
  /** Nothing where the language is guessed from the letters of the name. */
  readonly language: Form.Cell<NameLanguage | null, Whole>;
}

/** The times for which a domain can be had, each with its price. */
const termChoices = (words: Wording, texts: StoreTexts, currency: Currency, terms: ReadonlyArray<Term>) =>
  Array.map(terms, (term) => ({ value: `${term.years}`, label: termText(words, texts, currency, term) }));

/** For how long a domain in the cart is wanted, which is changed where it stands. */
export const TermChoice = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  look: Look,
  { kind, name, years }: KeptDomain,
  label: string,
  chosen: (years: number) => M,
) =>
  Extensions(h, {
    key: "term",
    props: { look },
    view: (list) =>
      h.div.children(
        Option.getOrNull(
          pipe(
            AsyncResult.value(list),
            Option.flatMap(({ currency, extensions }) =>
              pipe(
                Array.findFirst(extensions, ({ extension }) => Option.contains(extensionOf(name), extension)),
                Option.map(({ prices }) => ({ currency, terms: termsOf(prices, kind) })),
              ),
            ),
            // Where there is only one, there is nothing to choose.
            Option.filter(({ terms }) => terms.length > 1),
            Option.map(({ currency, terms }) =>
              SelectField(h, words, {
                id: `years-${name}`,
                name: `years-${name}`,
                label,
                options: termChoices(words, texts, currency, terms),
                value: `${years}`,
                isRequired: true,
                onPick: (value) => Option.getOrUndefined(Option.map(Number.parse(value), chosen)),
              }),
            ),
          ),
        ),
      ),
  });

const inText: Form.Notation<number> = {
  show: (years) => `${years}`,
  read: (years) => Option.getOrElse(Number.parse(years), () => noNumber),
};

/** The fields that a domain has because of its extension. There are none before it has one. */
export const TermFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  fields: Fields<M, Whole>,
  look: Look,
  { authCode, isPremium = false, kind, language, name, years }: Chosen<Whole>,
) => {
  const { domain } = texts;
  const host = Schema.decodeOption(HostName)(name);
  const wanted = Option.flatMap(host, extensionOf);
  const isInternationalName = kind === "register" && Option.exists(host, isInternational);
  return Option.isNone(wanted)
    ? null
    : Extensions(h, {
        key: "years",
        props: { look },
        view: (list) =>
          Loaded(h, words, list, ({ currency, extensions }) =>
            pipe(
              Array.findFirst(extensions, ({ extension }) => extension === wanted.value),
              Option.match({
                onNone: () => h.p.class("notice notice-warn").children(domain.noExtension),
                onSome: ({ authCodeRequired, international, prices }) => {
                  const terms = termsOf(prices, kind);
                  if (Array.isReadonlyArrayEmpty(terms)) {
                    return h.p.class("notice notice-warn").children(domain.noKind[kind]);
                  }
                  if (isInternationalName && !international) {
                    return h.p.class("notice notice-warn").children(words.messages.rule.domain_ascii_only);
                  }
                  return h.div.class("stack").children(
                    kind === "transfer" &&
                      authCodeRequired &&
                      fields.optionalText(authCode, {
                        label: domain.authCode,
                        hint: domain.authCodeHint,
                        isDemanded: true,
                      }),
                    isInternationalName &&
                      Option.isSome(host) &&
                      fields.optionalSelect(
                        { ...language, value: languageFor(kind, host.value, language.value) },
                        {
                          label: domain.language,
                          none: domain.noLanguage,
                          options: nameLanguages(words),
                        },
                      ),
                    isPremium
                      ? null
                      : years !== null &&
                          fields.select(Form.inNotation(years, inText), {
                            label: domain.years,
                            options: termChoices(words, texts, currency, terms),
                          }),
                  );
                },
              }),
            ),
          ),
      });
};

/** What a domain can have beside its name, each with what a year of it costs. There is nothing before it has an extension. */
export const extraFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  fields: Fields<M, Whole>,
  list: AsyncResult.AsyncResult<StoreExtensions, unknown>,
  { extras, name }: { readonly name: string; readonly extras: Form.Cell<ReadonlyArray<DomainExtra>, Whole> },
) => {
  const extension = Option.flatMap(Schema.decodeOption(HostName)(name), extensionOf);
  const priced = Option.flatMap(AsyncResult.value(list), ({ currency, extensions }) =>
    Option.map(
      Array.findFirst(extensions, (one) => Option.contains(extension, one.extension)),
      ({ extras: offered }) => ({ currency, offered }),
    ),
  );
  const priceOf = (extra: DomainExtra) =>
    Option.flatMap(priced, ({ currency, offered }) =>
      Option.map(
        Array.findFirst(offered, (one) => one.extra === extra),
        ({ price }) => texts.price.annually(words.format.money({ amount: price, currency })),
      ),
    );
  // What was chosen for another extension stays in sight, so that it can be taken back.
  const shown = Array.filter(
    DomainExtra.literals,
    (extra) => Option.isSome(priceOf(extra)) || Array.contains(extras.value, extra),
  );
  return Array.map(shown, (extra) =>
    h.div.key(extra).children(
      fields.member(extras, extra, {
        label: words.messages.vocabulary.domainExtra[extra],
        end: Option.getOrUndefined(priceOf(extra)),
      }),
    ),
  );
};

/** The same alone, in the form of a domain. */
export const ExtraFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  fields: Fields<M, Whole>,
  look: Look,
  chosen: Parameters<typeof extraFields<M, Whole>>[5],
) =>
  Extensions(h, {
    key: "extras",
    props: { look },
    view: (list) => h.div.class("order-ticks").children(...extraFields(h, words, texts, fields, list, chosen)),
  });

/** A domain that comes into the cart, or is there and is changed. */
export const DomainForm = Form.about("DomainForm", Look, {
  input: KeptDomain,
  command: Trial,
  args: (domain, look) => ({ wanted: { items: [], domains: [domain] }, look }),
  isFleeting: true,
});

/** A domain as it is wanted at first. */
export const usualDomain = (name: HostName, kind: DomainKind): KeptDomain => ({
  name,
  kind,
  years: 1,
  authCode: null,
  extras: [],
  nameservers: [],
  language: languageFor(kind, name, null),
});
