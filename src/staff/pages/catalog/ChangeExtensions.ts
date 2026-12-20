/** Changes the same of many extensions. Whatever is not touched in the form stays as it is at each of them. */
import { Array, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import { ExtensionsChange } from "#domain/Extensions";
import { registrars } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { DomainExtra } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { categoriesOf, labelsOf } from "./ExtensionForm.ts";
import { GetCatalogChoices, ListExtensions } from "./Parts.ts";

class ChangeThem extends UiHttpApi.CommandService<ChangeThem>()("staff/ChangeExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "changeExtensions",
}) {}

const ChangeForm = Form.make("ChangeForm", {
  input: ExtensionsChange,
  command: ChangeThem,
  args: (payload) => ({ payload }),
});
type Values = typeof ExtensionsChange.Encoded;

const { Extensions: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Changed: {} });

export const ChangeExtensions = Html.component({
  name: "ChangeExtensions",
  props: Schema.Struct({ route: StaffRoute.subset(["ChangeExtensions"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    extensions: { query: ListExtensions, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Changed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { choices: wanted, extensions: listed } = h.queries;
      const { texts, visit, words } = h.reads;
      const { extensions: extensionTexts } = texts.catalog;
      const { change: ask } = extensionTexts;
      const { domainExtra } = words.messages.vocabulary;
      const { category, registrar } = h.props.route.search;
      const [currency] = visit.site.currencies;

      /** A choice for something that can also stay as it is. */
      const kept = { value: "asIs", label: ask.asIs } as const;

      const inputs = (
        fields: Fields.Fields<typeof Message.Type, Values>,
        value: Values,
        choices: CatalogChoices,
        own: Currency,
      ) => {
        const { acceptanceRequired, authCodeRequired, extras = {}, join = [], leave = [], years = null } = value;
        const categories = categoriesOf(words, choices);
        const offered = { asIs: undefined, none: null, price: noNumber };
        return fields.form(
          fields.lines(fields.cell("extensions"), { label: ask.extensions, hint: ask.extensionsHint, rows: 8 }),
          fields.select(
            {
              path: "registrar",
              value: value.registrar === undefined ? "asIs" : (value.registrar ?? "none"),
              set: (next) =>
                next === "asIs"
                  ? Struct.omit(value, ["registrar"])
                  : { ...value, registrar: next === "none" ? null : next },
            },
            {
              label: extensionTexts.registrar,
              options: [
                kept,
                { value: "none", label: extensionTexts.noRegistrar },
                ...Array.map(choices.registrars, (name) => ({ value: name, label: registrars[name].label })),
              ],
            },
          ),
          fields.select(
            {
              path: "authCodeRequired",
              value: authCodeRequired === undefined ? "asIs" : authCodeRequired ? "yes" : "no",
              set: (next) =>
                next === "asIs"
                  ? Struct.omit(value, ["authCodeRequired"])
                  : { ...value, authCodeRequired: next === "yes" },
            },
            {
              label: extensionTexts.authCodeRequired,
              options: [kept, { value: "yes", label: ask.withCode }, { value: "no", label: ask.withoutCode }],
            },
          ),
          fields.select(
            {
              path: "acceptanceRequired",
              value: acceptanceRequired === undefined ? "asIs" : acceptanceRequired ? "yes" : "no",
              set: (next) =>
                next === "asIs"
                  ? Struct.omit(value, ["acceptanceRequired"])
                  : { ...value, acceptanceRequired: next === "yes" },
            },
            {
              label: ask.registers,
              options: [kept, { value: "no", label: ask.whenPaid }, { value: "yes", label: ask.whenAccepted }],
            },
          ),
          fields.select(
            {
              path: "label",
              value: value.label === undefined ? "asIs" : (value.label ?? "none"),
              set: (next) =>
                next === "asIs" ? Struct.omit(value, ["label"]) : { ...value, label: next === "none" ? null : next },
            },
            {
              label: extensionTexts.label,
              options: [kept, { value: "none", label: extensionTexts.noLabel }, ...labelsOf(words)],
            },
          ),
          categories.length > 0 &&
            fields.checks(
              { path: "join", value: join, set: (next) => ({ ...value, join: next }) },
              { label: ask.join, options: categories },
            ),
          categories.length > 0 &&
            fields.checks(
              { path: "leave", value: leave, set: (next) => ({ ...value, leave: next }) },
              { label: ask.leave, options: categories },
            ),
          fields.optionalInteger(
            {
              path: "years",
              value: years,
              set: (next) => (next === null ? Struct.omit(value, ["years"]) : { ...value, years: next }),
            },
            { label: ask.years, hint: ask.yearsHint },
          ),
          ...Array.flatMap(DomainExtra.literals, (extra) => {
            const price = extras[extra];
            const set = (next: number | null | undefined): Values => ({
              ...value,
              extras: { ...Struct.omit(extras, [extra]), ...(next === undefined ? {} : { [extra]: next }) },
            });
            return [
              fields.select(
                {
                  path: `extras.${extra}.offer`,
                  value: price === undefined ? "asIs" : price === null ? "none" : "price",
                  set: (next) => set(offered[next]),
                },
                {
                  label: domainExtra[extra],
                  options: [kept, { value: "none", label: ask.notOffered }, { value: "price", label: ask.forPrice }],
                },
              ),
              typeof price === "number" &&
                fields.amount({ path: `extras.${extra}`, value: price, set }, own, {
                  label: ask.price(domainExtra[extra]),
                }),
            ];
          }),
          fields.submit(ask.send),
        );
      };

      return Page(h, {
        props: { title: texts.titles.ChangeExtensions },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(h.a.attr("href", StaffRoute.Extensions.href()).children(texts.titles.Extensions)),
            Loaded(h, words, AsyncResult.all({ choices: wanted, extensions: listed }), ({ choices, extensions }) => {
              const chosen = pipe(
                extensions,
                Array.filter((one) => registrar === undefined || one.registrar === registrar),
                Array.filter((one) => category === undefined || Array.contains(one.categories, category)),
                Array.map(({ extension }) => extension),
              );
              return h.div.class("stack").children(
                Filter(
                  h,
                  words,
                  StaffRoute.ChangeExtensions.href(),
                  FilterChoice(h, words, {
                    label: extensionTexts.registrar,
                    name: "registrar",
                    value: registrar,
                    options: Array.map(choices.registrars, (value) => ({ value, label: registrars[value].label })),
                  }),
                  FilterChoice(h, words, {
                    label: extensionTexts.categories,
                    name: "category",
                    value: category,
                    options: categoriesOf(words, choices),
                  }),
                ),
                currency !== undefined &&
                  ChangeForm(h, {
                    key: `${registrar} ${category}`,
                    props: { subject: null, initial: { extensions: chosen } },
                    onEmit: { Sent: () => Message.Changed() },
                    view: (form) => inputs(Fields.of(h, words, form), form.whole.value, choices, currency),
                  }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListExtensions.layer, GetCatalogChoices.layer, ChangeThem.layer]));
