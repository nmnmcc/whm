/** What each part of a product says, in words, for where what it is stands beside what it would be. */
import { Array, Match, Option, pipe, Predicate, Redacted } from "effect";

import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { Recurring } from "#domain/Cycle";
import type { ModuleSettings } from "#domain/Modules";
import type { OptionGroupEntry } from "#domain/Options";
import { PaidCycle } from "#domain/Prices";
import { type Payment, pricesOf, type ProductChange, type ProductPart, type ProductView } from "#domain/Products";
import type { TranslatedNotes } from "#domain/Translated";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { brought } from "../../ModuleFields.ts";
import { compared, each, line, type Line, named, perhaps, translated } from "../../Values.ts";
import type { Shelves } from "./Parts.ts";

export interface Around extends Shelves {
  readonly optionGroups: ReadonlyArray<OptionGroupEntry>;
  readonly currencies: ReadonlyArray<CurrencyView>;
  readonly choices: CatalogChoices;
}

type Telling = {
  readonly [Part in ProductPart]: (value: ProductView[Part]) => ReadonlyArray<Line>;
};

const isTranslated = (setting: ModuleSettings[string]): setting is typeof TranslatedNotes.Encoded =>
  Predicate.isObject(setting) && !Redacted.isRedacted(setting);

const tellingIn = (words: Wording, texts: StaffTexts, around: Around): Telling => {
  const { choices, currencies, groups, optionGroups, products } = around;
  const { format, messages, naming, translate } = words;
  const { vocabulary } = messages;
  const { catalog: common, setup } = texts;
  const own = common.products;

  const onOff = (isOn: boolean) => line(isOn ? setup.isOn : setup.isOff);
  /** The name of something by its ID. What is gone has none. */
  const nameIn = <Id extends string>(
    all: ReadonlyArray<{ readonly id: Id; readonly name: Parameters<typeof translate>[0] }>,
  ) => {
    const names = new Map(Array.map(all, ({ id, name }) => [id, translate(name)] as const));
    return (id: Id) => names.get(id) ?? "–";
  };
  const productNames = each(nameIn(products));
  const mail = perhaps((id: string) =>
    Option.match(
      Array.findFirst(choices.welcomeTemplates, (one) => one.id === id),
      { onNone: () => "–", onSome: ({ name }) => name },
    ),
  );

  /** In the order of the table that they are entered in, whatever order they came in. */
  const priced = (payment: Payment): ReadonlyArray<Line> =>
    Array.flatMap(currencies, (currency) =>
      Array.flatMap(PaidCycle.literals, (cycle) =>
        pipe(
          Array.findFirst(pricesOf(payment), (one) => one.currency === currency.code && one.cycle === cycle),
          Option.match({
            onNone: () => [],
            onSome: ({ price, setupFee }) => [
              { about: vocabulary.cycle[cycle], text: format.money({ amount: price, currency }) },
              ...(setupFee > 0
                ? [
                    {
                      about: `${vocabulary.cycle[cycle]} · ${common.prices.setupFee}`,
                      text: format.money({ amount: setupFee, currency }),
                    },
                  ]
                : []),
            ],
          }),
        ),
      ),
    );

  /** A setting of the panel in the words of its form. */
  const settings = ({ name, settings: values }: { readonly name: string; readonly settings: ModuleSettings }) =>
    pipe(
      choices.panels,
      Array.findFirst((panel) => panel.name === name),
      Option.match({
        onNone: () => [],
        onSome: (panel) =>
          Array.flatMap(brought(words, panel.fields), ({ choices: called, label: about, name: key }): Array<Line> => {
            const value = values[key];
            const text =
              value === undefined || value === null || value === ""
                ? null
                : Predicate.isBoolean(value)
                  ? value
                    ? setup.isOn
                    : setup.isOff
                  : Predicate.isNumber(value)
                    ? format.number(value)
                    : Predicate.isString(value)
                      ? (called[value] ?? value)
                      : isTranslated(value)
                        ? translate(value)
                        : null;
            return text === null ? [] : [{ about, text }];
          }),
      }),
    );

  return {
    name: translated,
    description: translated,
    searchTexts: ({ description, title }) => [...translated(title), ...translated(description)],
    place: (place) =>
      place === null
        ? []
        : [
            { about: own.group, text: nameIn(groups)(place.groupId) },
            { about: common.address, text: place.slug },
            ...pipe(
              groups,
              Array.findFirst(({ id }) => id === place.groupId),
              Option.match({
                onNone: () => [],
                onSome: ({ traits }) =>
                  Array.flatMap(traits, ({ id, name }) => {
                    const had = place.traits[id];
                    return had === undefined
                      ? []
                      : [
                          {
                            about: translate(name),
                            text: translate(had) === "" ? setup.isOn : translate(had),
                          },
                        ];
                  }),
              }),
            ),
          ],
    kind: named(vocabulary.productKind),
    requireDomain: onOff,
    suspendsParent: onOff,
    taxable: onOff,
    quantities: named(vocabulary.quantities),
    setup: named(vocabulary.setup),
    termDays: perhaps(format.days),
    welcomeTemplateId: mail,
    farewellTemplateId: mail,
    delivery: Match.valueTags({
      Staff: () => line(own.noPanel),
      Feature: ({ feature: { key, value } }) => [
        { text: own.feature },
        { about: own.featureKey, text: key },
        { about: own.featureValue, text: value },
      ],
      Account: ({ plan, serverGroup }) => [
        { text: moduleName(plan.name, naming) },
        { about: own.serverGroup, text: serverGroup === "" ? own.anyServer : serverGroup },
        ...settings(plan),
      ],
    }),
    payment: (payment) => [
      ...Match.valueTags(payment, {
        Free: () => line(vocabulary.payType.free),
        Onetime: () => line(vocabulary.payType.onetime),
        Recurring: ({ billingDay, chargeNextDays, periods, renewAhead }) => [
          { text: vocabulary.payType.recurring },
          ...(periods === null ? [] : [{ about: own.periods, text: format.number(periods) }]),
          ...(billingDay === null
            ? []
            : [
                { about: own.billingDay, text: format.number(billingDay) },
                { about: own.chargeNextDays, text: format.days(chargeNextDays) },
              ]),
          ...(renewAhead === null
            ? []
            : Array.map(Recurring.literals, (cycle) => ({
                about: `${own.renewAheadDays} · ${vocabulary.cycle[cycle]}`,
                text: format.days(renewAhead[cycle]),
              }))),
        ],
      }),
      ...priced(payment),
    ],
    upgrades: productNames,
    addons: productNames,
    parents: productNames,
    optionGroups: each(nameIn(optionGroups)),
  };
};

/** Tells what a part is and what it would be. Where both have many lines, each has only those that the other lacks. */
export const comparisonIn = (words: Wording, texts: StaffTexts, around: Around) => {
  const telling = tellingIn(words, texts, around);
  const tell = <Part extends ProductPart>(part: Part, value: ProductView[Part]) => telling[part](value);
  return (part: ProductPart, product: ProductView, change: ProductChange) =>
    compared(tell(part, product[part]), tell(part, { ...product, ...change }[part]));
};
