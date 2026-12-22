/** Domains that are to be ordered: which ones were found, and what there is to choose for each. */
import { Array, Number, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Choice } from "#components/Choice";
import { nameLanguages } from "#components/domain/NameLanguages";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Badge, type Mood } from "#components/Show";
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

/** Such as "ID protection (+ €2.00 per year)". */
const extraText = (
  { format, messages }: Wording,
  texts: StoreTexts,
  currency: Currency,
  extra: DomainExtra,
  price: Amount,
): string => {
  const name = messages.vocabulary.domainExtra[extra];
  return price === 0 ? name : texts.plus(name, texts.price.annually(format.money({ amount: price, currency })));
};

const labelMoods: Readonly<Record<ExtensionLabel, Mood>> = { hot: "warn", new: "good", sale: "good" };

/** What draws attention to an extension. */
const LabelBadge = <M>(h: Html.H<M>, { messages: { vocabulary } }: Wording, label: ExtensionLabel | null) =>
  label !== null && Badge(h, labelMoods[label], vocabulary.extensionLabel[label]);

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
        onSome: (term) =>
          term.years === 1
            ? words.format.money({ amount: term.price, currency })
            : termText(words, texts, currency, term),
      }),
    isNumber: true,
    // Beside the extension stands what a new domain costs, which is what most look for.
    needsName: kind !== "register",
  });
  return h.div.class("extensions").children(
    Table(h, words, {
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
          needsName: true,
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
    }),
  );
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

/** What was found for a name, each with what can be done with it. */
export const Finds = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  { currency, domains }: FoundDomains,
  action: (found: FoundDomain) => C,
) =>
  Table(h, words, {
    rows: domains,
    key: ({ name }) => name,
    empty: { add: null },
    columns: [
      {
        name: texts.domain.name,
        cell: ({ extension, name, state }) =>
          h.div(
            h.div(words.format.host(name)),
            h.span
              .class("row")
              .children(
                Badge(h, moods[state], texts.domain.states[state]),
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
        name: texts.domain.price,
        cell: ({ extension, premium, state }) =>
          extension === null || state === "premium" || state === "taken" || isHindered(state)
            ? premium !== null &&
              texts.domain.premiumTerm(
                words.format.money({ amount: premium.register, currency }),
                words.format.money({ amount: premium.renew, currency }),
              )
            : Option.match(firstTerm(extension.prices, "register"), {
                onNone: () => null,
                onSome: (term) => termText(words, texts, currency, term),
              }),
        isNumber: true,
      },
      { name: null, cell: action },
    ],
  });

const Extensions = Html.component({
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
  readonly extras: Form.Cell<ReadonlyArray<DomainExtra>, Whole>;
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
  chosen: (years: number) => M,
) =>
  Extensions(h, {
    props: { look },
    view: (list) =>
      h.div.class("form").children(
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
              Choice(h, {
                props: {
                  label: texts.domain.years,
                  options: termChoices(words, texts, currency, terms),
                  value: `${years}`,
                },
                onEmit: {
                  Picked: ({ value }) => Option.getOrUndefined(Option.map(Number.parse(value), chosen)),
                  Typed: () => undefined,
                },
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
  { authCode, extras, isPremium = false, kind, language, name, years }: Chosen<Whole>,
) => {
  const { domain } = texts;
  const host = Schema.decodeOption(HostName)(name);
  const wanted = Option.flatMap(host, extensionOf);
  const isInternationalName = kind === "register" && Option.exists(host, isInternational);
  return Option.isNone(wanted)
    ? null
    : Extensions(h, {
        props: { look },
        view: (list) =>
          Loaded(h, words, list, ({ currency, extensions }) =>
            pipe(
              Array.findFirst(extensions, ({ extension }) => extension === wanted.value),
              Option.match({
                onNone: () => h.p.class("notice notice-warn").children(domain.noExtension),
                onSome: ({ authCodeRequired, extras: offered, international, prices }) => {
                  const terms = termsOf(prices, kind);
                  if (Array.isReadonlyArrayEmpty(terms)) {
                    return h.p.class("notice notice-warn").children(domain.noKind[kind]);
                  }
                  if (isInternationalName && !international) {
                    return h.p.class("notice notice-warn").children(words.messages.rule.domain_ascii_only);
                  }
                  const priceOf = (extra: DomainExtra) => Array.findFirst(offered, (one) => one.extra === extra);
                  // What was chosen for another extension stays in sight, so that it can be taken back.
                  const shown = Array.filter(
                    DomainExtra.literals,
                    (extra) => Option.isSome(priceOf(extra)) || Array.contains(extras.value, extra),
                  );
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
                          hint: domain.languageHint,
                          none: domain.noLanguage,
                          options: nameLanguages(words),
                        },
                      ),
                    isPremium
                      ? h.p.class("faint small").children(domain.premiumHint)
                      : years !== null &&
                          fields.select(Form.inNotation(years, inText), {
                            label: domain.years,
                            options: termChoices(words, texts, currency, terms),
                          }),
                    ...Array.map(shown, (extra) =>
                      fields.checkbox(
                        {
                          path: `${extras.path}.${extra}`,
                          value: Array.contains(extras.value, extra),
                          set: (isWanted) =>
                            extras.set(
                              isWanted
                                ? Array.append(extras.value, extra)
                                : Array.filter(extras.value, (other) => other !== extra),
                            ),
                        },
                        {
                          label: Option.match(priceOf(extra), {
                            onNone: () => words.messages.vocabulary.domainExtra[extra],
                            onSome: ({ price }) => extraText(words, texts, currency, extra, price),
                          }),
                          hint: domain.extraHints[extra],
                        },
                      ),
                    ),
                  );
                },
              }),
            ),
          ),
      });
};

/** A domain that comes into the cart, or is there and is changed. */
export const DomainForm = Form.about("DomainForm", Look, {
  input: KeptDomain,
  command: Trial,
  args: (domain, look) => ({ wanted: { items: [], domains: [domain], renewals: [] }, look }),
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
