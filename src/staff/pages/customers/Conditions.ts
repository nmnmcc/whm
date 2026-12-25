/** Conditions on customers and on what they have: how staff enter them, and how they read them back. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Unfold } from "#components/Unfold";
import { Words, type Wording } from "#components/Words";
import { Reach } from "#domain/Campaigns";
import {
  anyService,
  type Choices,
  type CustomerConditions,
  type DomainsOwned,
  type FieldCondition,
  type ServiceConditions,
  type ServicesOwned,
} from "#domain/Conditions";
import { shownOf } from "#domain/CustomFields";
import { Cycle } from "#domain/Cycle";
import { endonyms, Language } from "#domain/Language";
import { CustomerStatus, DomainStatus, ServiceStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { choiceLabel, shownText } from "#localization/Shown";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

export class GetChoices extends UiHttpApi.QueryService<GetChoices>()("staff/GetConditionChoices", {
  ...queries,
  group: "campaigns",
  endpoint: "choices",
}) {}
class CountReach extends UiHttpApi.QueryService<CountReach>()("staff/CountReach", {
  ...queries,
  group: "campaigns",
  endpoint: "reach",
}) {}

/** Pages with conditions provide this. */
export const conditionLayers = [GetChoices.layer, CountReach.layer] as const;

type Offers<A extends string> = ReadonlyArray<{ readonly value: A; readonly label: string }>;

/** What each list of conditions offers. */
const literal = <A extends string>(values: ReadonlyArray<A>, labels: Readonly<Record<A, string>>): Offers<A> =>
  Array.map(values, (value) => ({ value, label: labels[value] }));

const named = <A extends string>(records: ReadonlyArray<{ readonly id: A; readonly name: string }>): Offers<A> =>
  Array.map(records, ({ id, name }) => ({ value: id, label: name }));

/** What each list of conditions offers. */
const offersOf = ({ format, messages, translate }: Wording, choices: Choices) => {
  const { vocabulary } = messages;
  const translated = <A extends string>(
    records: ReadonlyArray<{ readonly id: A; readonly name: Choices["products"][number]["name"] }>,
  ): Offers<A> => Array.map(records, ({ id, name }) => ({ value: id, label: translate(name) }));
  return {
    statuses: literal(CustomerStatus.literals, vocabulary.customerStatus),
    groups: named(choices.groups),
    countries: Array.map(choices.countries, (value) => ({ value, label: format.country(value) })),
    languages: literal(Language.literals, endonyms),
    products: translated(choices.products),
    servers: named(choices.servers),
    addons: translated(choices.addons),
    cycles: literal(Cycle.literals, vocabulary.cycle),
    serviceStatuses: literal(ServiceStatus.literals, vocabulary.serviceStatus),
    extensions: Array.map(choices.extensions, (value) => ({ value, label: value })),
    domainStatuses: literal(DomainStatus.literals, vocabulary.domainStatus),
  };
};

/** The names of what was chosen, in the order of the choices. */
const namesOf = <A extends string>({ format }: Wording, offers: Offers<A>, chosen: ReadonlyArray<A>) =>
  format.list(Array.flatMap(offers, ({ label, value }) => (Array.contains(chosen, value) ? [label] : [])));

/** Fields for what the parts of a form can be, which unfold as they are not needed every time. */
const inputs = <M, Whole extends object>(h: Html.H<M>, { format }: Wording, fields: Fields.Fields<M, Whole>) => ({
  /** Any of some things. There is nothing to ask if there is nothing to choose. */
  facet: <A extends string>(cell: Form.Cell<ReadonlyArray<A>, Whole>, label: string, offers: Offers<A>) =>
    Array.isReadonlyArrayNonEmpty(offers) &&
    Unfold(
      h,
      h.span(label, cell.value.length > 0 && ` · ${format.count(cell.value.length).text}`),
      fields.checks(cell, { label, options: offers }),
    ).key(cell.path),
});

type TypedServices = typeof ServiceConditions.Encoded;

/** Which services are meant. */
export const ServiceInputs = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { campaigns: own, titles }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  { path, set, value }: Form.Cell<TypedServices, Whole>,
  choices: Choices,
) => {
  const { facet } = inputs(h, words, fields);
  const offers = offersOf(words, choices);
  const of = <K extends keyof TypedServices>(key: K): Form.Cell<TypedServices[K], Whole> => ({
    path: `${path}.${key}`,
    value: value[key],
    set: (next) => set({ ...value, [key]: next }),
  });
  return [
    facet(of("products"), titles.Products, offers.products),
    facet(of("addons"), titles.Addons, offers.addons),
    facet(of("servers"), titles.Servers, offers.servers),
    facet(of("cycles"), own.cycles, offers.cycles),
    facet(of("statuses"), own.status, offers.serviceStatuses),
  ] as const;
};

type TypedCustomers = typeof CustomerConditions.Encoded;
type Offered = Choices["fields"];

/** What people read of a value that a condition names. */
const labelOf = (words: Wording, shape: Offered[number]["shape"], value: string): string =>
  Option.match(shownOf(shape, value), { onNone: () => value, onSome: (shown) => shownText(words, shown) });

/** What a custom field has to hold: one of its choices, a text, or for a box only that it is ticked. */
const FieldInputs = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  own: StaffTexts["campaigns"],
  fields: Fields.Fields<M, Whole>,
  condition: Form.Cell<typeof FieldCondition.Encoded, Whole>,
  offered: Offered,
) => {
  const is = Form.at(condition, "is");
  const shape = Array.findFirst(offered, ({ id }) => id === condition.value.field).pipe(
    Option.map((field) => field.shape),
  );
  return h.div.class("stack").children(
    fields.select(
      {
        path: `${condition.path}.field`,
        value: condition.value.field,
        // Values of one field mean nothing for another.
        set: (field) => condition.set({ field, is: [] }),
      },
      {
        label: own.field,
        options: Array.map(offered, ({ id, name }) => ({ value: id, label: words.translate(name) })),
      },
    ),
    Option.match(shape, {
      onNone: () => null,
      onSome: (known) => {
        if (known._tag === "Tick") return null;
        if (known._tag === "Choice") {
          return fields.checks(is, {
            label: own.fieldIs,
            options: Array.map(known.choices, (choice) => ({ value: choice.value, label: choiceLabel(words, choice) })),
          });
        }
        return fields.text(
          {
            path: `${is.path}.0`,
            value: Option.getOrElse(Array.head(is.value), () => ""),
            set: (text) => is.set(text === "" ? [] : [text]),
          },
          { label: own.fieldIs },
        );
      },
    }),
  );
};

const blankServices: typeof ServicesOwned.Encoded = { ...anyService, statuses: ["active"], atLeast: 1, atMost: null };
const blankDomains: typeof DomainsOwned.Encoded = { extensions: [], statuses: ["active"], atLeast: 1, atMost: null };

/** Which customers are meant, by what is known of them and by what they have. */
export const CustomerInputs = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  conditions: Form.Cell<TypedCustomers, Whole>,
  choices: Choices,
) => {
  const { campaigns: own, titles } = texts;
  const { facet } = inputs(h, words, fields);
  const offers = offersOf(words, choices);
  const of = <K extends keyof TypedCustomers>(key: K) => Form.at(conditions, key);
  const quantity = <A extends { readonly atLeast: number; readonly atMost: number | null }>(
    each: Form.Cell<A, Whole>,
  ) =>
    h.div.class("row").children(
      fields.integer(
        {
          path: `${each.path}.atLeast`,
          value: each.value.atLeast,
          set: (atLeast) => each.set({ ...each.value, atLeast }),
        },
        { label: own.atLeast },
      ),
      fields.optionalInteger(
        {
          path: `${each.path}.atMost`,
          value: each.value.atMost,
          set: (atMost) => each.set({ ...each.value, atMost }),
        },
        { label: own.atMost, none: own.noLimit },
      ),
    );
  return fields.group(
    conditions.path,
    { label: own.conditions },
    facet(of("statuses"), own.status, offers.statuses),
    facet(of("groups"), titles.CustomerGroups, offers.groups),
    facet(of("countries"), own.countries, offers.countries),
    facet(of("languages"), own.languages, offers.languages),
    h.div
      .class("row")
      .children(
        fields.optionalDay(of("registeredFrom"), { label: own.registeredFrom }),
        fields.optionalDay(of("registeredUntil"), { label: own.registeredUntil }),
      ),
    fields.entries(of("services"), {
      label: own.services,
      hint: own.quantityHint,
      add: own.addService,
      blank: blankServices,
      entry: (each) =>
        h.div
          .class("stack")
          .children(
            ...ServiceInputs(
              h,
              words,
              texts,
              fields,
              { path: each.path, value: each.value, set: (services) => each.set({ ...each.value, ...services }) },
              choices,
            ),
            quantity(each),
          ),
    }),
    fields.entries(of("domains"), {
      label: own.domains,
      hint: own.quantityHint,
      add: own.addDomain,
      blank: blankDomains,
      entry: (each) =>
        h.div
          .class("stack")
          .children(
            facet(Form.at(each, "extensions"), titles.Extensions, offers.extensions),
            facet(Form.at(each, "statuses"), own.status, offers.domainStatuses),
            quantity(each),
          ),
    }),
    Option.match(Array.head(choices.fields), {
      onNone: () => null,
      onSome: (first) =>
        fields.entries(of("fields"), {
          label: own.fields,
          hint: own.fieldsHint,
          add: own.addField,
          blank: { field: first.id, is: [] },
          entry: (each) => FieldInputs(h, words, own, fields, each, choices.fields),
        }),
    }),
  );
};

/** How many there may be, unless that is any number from one on. */
const between = (
  { format }: Wording,
  own: StaffTexts["campaigns"],
  { atLeast, atMost }: Pick<ServicesOwned, "atLeast" | "atMost">,
) =>
  [
    [own.atLeast, atLeast === 1 && atMost === null ? "" : format.number(atLeast)],
    [own.atMost, atMost === null ? (atLeast === 1 ? "" : own.noLimit) : format.number(atMost)],
  ] as const;

/** What services are meant, in words. */
export const serviceFacts = (
  words: Wording,
  { campaigns: own, titles }: StaffTexts,
  conditions: ServiceConditions,
  choices: Choices,
) => {
  const offers = offersOf(words, choices);
  const names = <A extends string>(found: Offers<A>, chosen: ReadonlyArray<A>) => namesOf(words, found, chosen);
  return [
    [titles.Products, names(offers.products, conditions.products)],
    [titles.Addons, names(offers.addons, conditions.addons)],
    [titles.Servers, names(offers.servers, conditions.servers)],
    [own.cycles, names(offers.cycles, conditions.cycles)],
    [own.status, names(offers.serviceStatuses, conditions.statuses)],
  ] as const;
};

/** What is asked for of customers, and any of what. Of a status it says whose it is. */
const askedOf = (
  words: Wording,
  texts: StaffTexts,
  conditions: CustomerConditions,
  choices: Choices,
): ReadonlyArray<readonly [name: string, value: string]> => {
  const { campaigns: own, titles } = texts;
  const { format } = words;
  const offers = offersOf(words, choices);
  const names = <A extends string>(found: Offers<A>, chosen: ReadonlyArray<A>) => namesOf(words, found, chosen);
  const day = (value: CustomerConditions["registeredFrom"]) => (value === null ? "" : format.day(value));
  return Array.filter(
    [
      [own.status, names(offers.statuses, conditions.statuses)] as const,
      [titles.CustomerGroups, names(offers.groups, conditions.groups)] as const,
      [own.countries, names(offers.countries, conditions.countries)] as const,
      [own.languages, names(offers.languages, conditions.languages)] as const,
      [own.registeredFrom, day(conditions.registeredFrom)] as const,
      [own.registeredUntil, day(conditions.registeredUntil)] as const,
      ...Array.flatMap(conditions.services, ({ statuses, ...owned }) => [
        [own.services, statuses.length > 0 ? names(offers.serviceStatuses, statuses) : own.any] as const,
        ...serviceFacts(words, texts, { ...owned, statuses: [] }, choices),
        ...between(words, own, owned),
      ]),
      ...Array.flatMap(conditions.domains, ({ statuses, ...owned }) => [
        [own.domains, statuses.length > 0 ? names(offers.domainStatuses, statuses) : own.any] as const,
        [titles.Extensions, names(offers.extensions, owned.extensions)] as const,
        ...between(words, own, owned),
      ]),
      ...Array.map(conditions.fields, ({ field, is }) => {
        const known = Array.findFirst(choices.fields, ({ id }) => id === field);
        return [
          Option.match(known, { onNone: () => own.field, onSome: ({ name }) => words.translate(name) }),
          Array.isReadonlyArrayEmpty(is)
            ? own.filledIn
            : format.list(
                Option.match(known, {
                  onNone: () => is,
                  onSome: ({ shape }) => Array.map(is, (value) => labelOf(words, shape, value)),
                }),
              ),
        ] as const;
      }),
    ],
    ([, value]) => value !== "",
  );
};

/** Which customers are meant, in one line of a list. */
export const ConditionsLine = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  conditions: CustomerConditions,
  choices: Choices,
) => {
  const asked = askedOf(words, texts, conditions, choices);
  return Array.isReadonlyArrayEmpty(asked)
    ? texts.campaigns.everyone
    : h.span
        .class("asked")
        .children(
          ...Array.map(asked, ([name, value], index) =>
            h.span.key(`${index}`).children(h.span.class("faint").children(name), " ", value),
          ),
        );
};

/** Which customers are meant, in words. */
export const CustomerFacts = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  conditions: CustomerConditions,
  choices: Choices,
) => {
  const asked = askedOf(words, texts, conditions, choices);
  return Array.isReadonlyArrayEmpty(asked)
    ? h.p(texts.campaigns.everyone)
    : h.dl.class("facts").children(
        // Two services of a kind can be asked for, so that a name can be there twice.
        ...Array.flatMap(asked, ([name, value], index) => [
          h.dt.key(`${index} name`).children(name),
          h.dd.key(`${index}`).children(value),
        ]),
      );
};

/** How many customers some conditions mean at the moment. */
export const Fit = Html.component({
  name: "Fit",
  props: Reach,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { reach: { query: CountReach, args: ({ props }) => ({ payload: props }), debounce: "400 millis" } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    return h.p.attr("role", "status").children(
      Option.match(AsyncResult.value(h.queries.reach), {
        onNone: () => words.messages.common.loading,
        onSome: ({ customers, skipped }) =>
          h.span
            .class("asked")
            .children(
              h.span(texts.campaigns.fit(words.format.count(customers))),
              skipped > 0 &&
                h.span(
                  h.span.class("faint").children(texts.campaigns.receipts.skipped),
                  " ",
                  words.format.number(skipped),
                ),
            ),
      }),
    );
  },
});
