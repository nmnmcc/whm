/** Everything that staff say of a domain extension: what it costs, how its domains are registered, and what comes after their expiry. */
import { Array, Option, pipe, Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Beside, Part } from "#components/Record";
import { Rows } from "#components/Table";
import { Course, type Step } from "#components/Timeline";
import type { Wording } from "#components/Words";
import { Amount } from "#domain/Amount";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import type { ExtensionEntry } from "#domain/ExtensionPrices";
import { type ExtensionEdit, usualPeriods } from "#domain/Extensions";
import { abilitiesIn, canHave } from "#domain/Modules";
import { DomainExtra, ExtensionLabel } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { StaffRoute } from "../../routes.ts";
import { extensionFee, ExtensionPriceFields } from "./PriceFields.ts";

type Values = typeof ExtensionEdit.Encoded;

/** A server to look up names at, before staff have said where it is. */
const lookupOf = (kind: "rdap" | "whois"): NonNullable<Values["lookup"]> =>
  kind === "rdap" ? { _tag: "rdap", server: "" } : { _tag: "whois", server: "", free: "" };

/** What draws attention to an extension in the store, to choose from. */
export const labelsOf = ({ messages: { vocabulary } }: Wording) =>
  Array.map(ExtensionLabel.literals, (value) => ({ value, label: vocabulary.extensionLabel[value] }));

export const categoriesOf = ({ translate }: Wording, { extensionCategories }: CatalogChoices) =>
  Array.map(extensionCategories, ({ id, name }) => ({ value: id, label: translate(name) }));

export const registrarsOf = ({ naming }: Wording, { registrars }: CatalogChoices, now: string | null = null) =>
  Array.map(now === null ? registrars : Array.union(registrars, [now]), (value) => ({
    value,
    label: moduleName(value, naming),
  }));

/** The fields for an extension, with its prices on one side and its registration on the other. */
export const ExtensionInputs = <M, Picks extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  {
    choices,
    currencies,
    entry,
    picks,
    shown: { currency, group },
  }: {
    readonly currencies: ReadonlyArray<CurrencyView>;
    readonly choices: CatalogChoices;
    readonly entry: ExtensionEntry;
    /** For whom and in which currency prices are shown. */
    readonly shown: {
      readonly currency: CurrencyView;
      readonly group: CatalogChoices["customerGroups"][number] | null;
    };
    /** The controls that change this. */
    readonly picks: Picks;
  },
) => {
  const fields = Fields.of(h, words, form);
  const { cell } = fields;
  const { format, messages } = words;
  const own = texts.catalog.extensions;
  const { change: said } = own;
  const { extension, extras: known } = entry;
  const { acceptanceRequired, lookup, registrar } = form.whole.value;
  const usual = usualPeriods(extension);
  const graceDays = form.whole.value.graceDays ?? usual.graceDays;
  const redemptionDays = form.whole.value.redemptionDays ?? usual.redemptionDays;
  const renewDaysBefore = form.whole.value.renewDaysBefore ?? usual.renewDaysBefore;
  const { days } = texts.catalog.products;
  const place = { currency, groupId: group?.id ?? null };
  const feeAt = (name: Parameters<typeof extensionFee>[3]) => extensionFee(form, cell("fees"), place, name);
  const money = (amount: number) => Fields.amountsOf(words, currency).show(amount);

  /** An amount in the currency that is shown. A group without one pays what everyone does. */
  const fee = (name: "grace" | "redemption", label: string) => {
    const { general, path, problem, set, value } = feeAt(name);
    return fields.optionalAmount({ path, value, set }, currency, {
      label,
      wrong: problem,
      none: general === null ? (name === "grace" ? own.freeOfCharge : own.notPossible) : money(general),
    });
  };
  const feeSaid = (name: "grace" | "redemption") => {
    const { general, value } = feeAt(name);
    return pipe(
      Option.fromNullOr(value ?? general),
      Option.flatMap(Schema.decodeOption(Amount)),
      Option.map((amount) => format.money({ amount, currency })),
      Option.getOrNull,
    );
  };

  const step = (when: Step["when"], day: number, name: string, costs: string | null = null): Step => ({
    when,
    name: costs === null ? name : `${name} · ${costs}`,
    at: `P${Math.abs(day)}D`,
    time: format.offset(day),
  });
  const course = [
    ...(renewDaysBefore === undefined ? [] : [step("past", -renewDaysBefore, own.renewable)]),
    step("now", 0, own.expiry),
    ...(graceDays > 0 ? [step("next", 0, own.graceDays, feeSaid("grace"))] : []),
    ...(redemptionDays > 0 ? [step("next", graceDays, own.redemptionDays, feeSaid("redemption"))] : []),
    step("next", graceDays + redemptionDays, own.deletion),
  ];

  const offered = Array.filter(DomainExtra.literals, (extra) =>
    canHave(abilitiesIn(words.naming.modules, registrar), extra),
  );
  const Extras = (rows: Array.NonEmptyReadonlyArray<DomainExtra>) =>
    Rows(h, words, {
      rows,
      key: (extra) => extra,
      columns: [
        { name: texts.catalog.name, cell: (extra) => messages.vocabulary.domainExtra[extra] },
        {
          name: own.price,
          cell: (extra) => {
            const { general, path, problem, set, value } = feeAt(extra);
            return value === null && group === null
              ? "–"
              : h.div.class("cell-field cell-price").children(
                  fields.optionalAmount({ path, value, set }, currency, {
                    label: messages.vocabulary.domainExtra[extra],
                    wrong: problem,
                    ...(general === null ? {} : { none: money(general) }),
                  }),
                );
          },
        },
        {
          name: texts.titles.Domains,
          isNumber: true,
          cell: (extra) => format.number(known[extra].domains),
        },
        ...(group === null
          ? [
              {
                name: own.orderable,
                cell: (extra: DomainExtra) =>
                  fields.rowSwitch(feeAt(extra), { label: messages.vocabulary.domainExtra[extra], start: 0 }),
              },
            ]
          : []),
      ],
    });

  const categories = categoriesOf(words, choices);
  const registrars = registrarsOf(words, choices, registrar);
  const standard = Array.findFirst(currencies, ({ isDefault }) => isDefault);

  return fields.sections(
    Beside(
      h,
      [
        h.section.class("form-pairs").children(
          h.div.class("stack").children(
            h.h2(own.register),
            Array.isReadonlyArrayNonEmpty(registrars)
              ? fields.optionalSelect(cell("registrar"), {
                  label: own.registrar,
                  none: own.noRegistrar,
                  options: registrars,
                })
              : h.p.class("notice").children(own.noRegistrars),
            registrar !== null &&
              fields.select(
                {
                  path: "acceptanceRequired",
                  value: acceptanceRequired ? "accepted" : "paid",
                  set: (next) => ({ ...form.whole.value, acceptanceRequired: next === "accepted" }),
                },
                {
                  label: said.registers,
                  options: [
                    { value: "paid", label: said.whenPaid },
                    { value: "accepted", label: said.whenAccepted },
                  ],
                },
              ),
            standard._tag === "Some" &&
              fields.optionalAmount(cell("cost"), standard.value, { label: own.cost, hint: own.costHint }),
            fields.optionalSelect(cell("label"), { label: own.label, none: own.noLabel, options: labelsOf(words) }),
            fields.integer(cell("shortest"), { label: own.shortest, unit: own.characters }),
            fields.integer(cell("longest"), { label: own.longest, unit: own.characters }),
            fields.checkbox(cell("authCodeRequired"), { label: own.authCodeRequired }),
            Array.isReadonlyArrayNonEmpty(categories) &&
              fields.checks(cell("categories"), { label: own.categories, options: categories }),
          ),
        ),
        h.section.class("form-pairs").children(
          h.div.class("stack").children(
            h.div
              .class("row-apart")
              .children(h.h2(own.lookups), h.a.attr("href", StaffRoute.Whois.href()).children(texts.titles.Whois)),
            fields.optionalSelect(
              {
                path: "lookup",
                value: lookup?._tag ?? null,
                set: (kind) => ({ ...form.whole.value, lookup: kind === null ? null : lookupOf(kind) }),
              },
              {
                label: own.lookup,
                none: own.iana,
                options: [
                  { value: "rdap", label: own.rdap },
                  { value: "whois", label: own.whois },
                ],
              },
            ),
            lookup !== null &&
              fields.text(
                {
                  path: "lookup.server",
                  value: lookup.server,
                  set: (server) => ({ ...form.whole.value, lookup: { ...lookup, server } }),
                },
                lookup._tag === "rdap"
                  ? { label: own.rdapServer, hint: own.rdapServerHint, type: "url" }
                  : { label: own.whoisServer, hint: own.whoisServerHint },
              ),
            lookup?._tag === "whois" &&
              fields.text(
                {
                  path: "lookup.free",
                  value: lookup.free,
                  set: (free) => ({ ...form.whole.value, lookup: { ...lookup, free } }),
                },
                { label: own.free, hint: own.freeHint },
              ),
          ),
        ),
      ],
      ExtensionPriceFields(h, words, texts, form, cell("prices"), currencies, place, picks),
      h.section.class("form-pairs").children(
        h.div.class("stack").children(
          h.h2(own.expiry),
          Course(h, course),
          fields.optionalInteger(cell("renewDaysBefore"), {
            label: own.renewDaysBefore,
            none: usual.renewDaysBefore === undefined ? own.renewAnyTime : format.number(usual.renewDaysBefore),
            unit: days,
          }),
          fields.optionalInteger(cell("graceDays"), {
            label: own.graceDays,
            none: format.number(usual.graceDays),
            unit: days,
          }),
          fields.optionalInteger(cell("redemptionDays"), {
            label: own.redemptionDays,
            none: format.number(usual.redemptionDays),
            unit: days,
          }),
          fee("grace", own.graceFee),
          fee("redemption", own.redemptionFee),
        ),
      ),
      Array.isReadonlyArrayNonEmpty(offered) && Part(h, { title: own.extras }, Extras(offered)),
    ),
    fields.save(),
  );
};
