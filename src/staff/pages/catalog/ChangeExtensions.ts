/** Changes the same of several extensions, in front of their list. Only what is ticked is changed. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Tag } from "#components/Show";
import { Words } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { ExtensionEntry } from "#domain/ExtensionPrices";
import { ExtensionsChange, SomeExtensions } from "#domain/Extensions";
import type { Currency } from "#domain/Money";
import { DomainExtra } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { categoriesOf, labelsOf, registrarsOf } from "./ExtensionForm.ts";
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
  needs: "catalog.change",
});
type Values = typeof ExtensionsChange.Encoded;

const yesOr = (is: boolean, yes: string, no: string) => (is ? yes : no);

const Message = UiSchema.TaggedEnum({ Changed: {} });

export const ChangeExtensions = Html.component({
  name: "ChangeExtensions",
  props: Schema.Struct({
    extensions: SomeExtensions,
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    choices: { query: GetCatalogChoices, args: () => ({}) },
    listed: { query: ListExtensions, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const own = texts.catalog.extensions;
      const { change: ask } = own;
      const { domainExtra, extensionLabel } = words.messages.vocabulary;
      const [currency] = visit.site.currencies;

      const inputs = (
        form: Fields.Parts<Values>,
        chosen: ReadonlyArray<ExtensionEntry>,
        choices: CatalogChoices,
        standard: Currency,
      ) => {
        const fields = Fields.of(h, words, form);
        const { value } = form.whole;
        const { extensions, ...asked } = value;
        const categories = categoriesOf(words, choices);

        /** What all of them have in common, or nothing if they differ. */
        const shared = <A>(of: (one: ExtensionEntry) => A): Option.Option<A> => {
          const [first, ...others] = Array.map(chosen, of);
          return first !== undefined && Array.every(others, (one) => Equal.equals(one, first))
            ? Option.some(first)
            : Option.none();
        };

        /** What is ticked is sent, and nothing else. */
        const put =
          <Key extends "acceptanceRequired" | "authCodeRequired" | "categories" | "label" | "registrar">(key: Key) =>
          (next: Option.Option<NonNullable<Values[Key]> | (null extends Values[Key] ? null : never)>): Values => ({
            extensions,
            ...Struct.omit(asked, [key]),
            ...Option.match(next, { onNone: () => ({}), onSome: (is) => ({ [key]: is }) }),
          });

        /** One thing with a box before it. As long as that is not ticked, it says what is there now. */
        const ticked = <A>(
          path: string,
          label: string,
          {
            now,
            said,
            set,
            start,
            value: next,
          }: {
            readonly now: Option.Option<A>;
            readonly said: (now: A) => string;
            /** Nothing while it stays as it is. */
            readonly value: Option.Option<A>;
            readonly start: A;
            readonly set: (next: Option.Option<A>) => Values;
          },
          field: (cell: Form.Cell<A, Values>) => Form.Drawn<typeof Message.Type>,
        ) =>
          fields.switched(
            {
              path,
              value: Option.getOrNull(Option.map(next, (is) => ({ is }))),
              set: (box) => set(Option.map(Option.fromNullOr(box), ({ is }) => is)),
            },
            {
              label,
              hint: Option.match(now, { onNone: () => ask.several, onSome: said }),
              start: { is: Option.getOrElse(now, () => start) },
            },
            (box) =>
              h.div.class("unlabelled").children(field({ path, value: box.value.is, set: (is) => box.set({ is }) })),
          );

        const { acceptanceRequired, authCodeRequired, extras = {} } = value;

        return fields.form(
          h.div.class("row").children(...Array.map(chosen, ({ extension }) => Tag(h, null, format.host(extension)))),
          ticked(
            "registrar",
            own.registrar,
            {
              value: Option.fromUndefinedOr(value.registrar),
              now: shared((one): string | null => one.registrar),
              said: (now) => (now === null ? own.noRegistrar : moduleName(now, words.naming)),
              start: null,
              set: put("registrar"),
            },
            (cell) =>
              fields.optionalSelect(cell, {
                label: own.registrar,
                none: own.noRegistrar,
                options: registrarsOf(words, choices),
              }),
          ),
          Array.isReadonlyArrayNonEmpty(categories) &&
            ticked(
              "categories",
              own.categories,
              {
                value: Option.fromUndefinedOr(value.categories),
                now: shared((one): ReadonlyArray<string> => one.categories),
                said: (now) =>
                  Array.isReadonlyArrayEmpty(now)
                    ? words.messages.common.none
                    : format.list(
                        Array.flatMap(categories, (one) => (Array.contains(now, one.value) ? [one.label] : [])),
                      ),
                start: [],
                set: put("categories"),
              },
              (cell) => fields.checks(cell, { label: own.categories, options: categories }),
            ),
          ticked(
            "label",
            own.label,
            {
              value: Option.fromUndefinedOr(value.label),
              now: shared(Struct.get("label")),
              said: (now) => (now === null ? own.noLabel : extensionLabel[now]),
              start: null,
              set: put("label"),
            },
            (cell) => fields.optionalSelect(cell, { label: own.label, none: own.noLabel, options: labelsOf(words) }),
          ),
          ticked(
            "acceptanceRequired",
            ask.registers,
            {
              value: Option.fromUndefinedOr(acceptanceRequired),
              now: shared(Struct.get("acceptanceRequired")),
              said: (is) => yesOr(is, ask.whenAccepted, ask.whenPaid),
              start: false,
              set: put("acceptanceRequired"),
            },
            ({ path, set, value: is }) =>
              fields.select(
                { path, value: yesOr(is, "accepted", "paid"), set: (next) => set(next === "accepted") },
                {
                  label: ask.registers,
                  options: [
                    { value: "paid", label: ask.whenPaid },
                    { value: "accepted", label: ask.whenAccepted },
                  ],
                },
              ),
          ),
          ticked(
            "authCodeRequired",
            own.authCodeRequired,
            {
              value: Option.fromUndefinedOr(authCodeRequired),
              now: shared(Struct.get("authCodeRequired")),
              said: (is) => yesOr(is, ask.withCode, ask.withoutCode),
              start: true,
              set: put("authCodeRequired"),
            },
            ({ path, set, value: is }) =>
              fields.select(
                { path, value: yesOr(is, "yes", "no"), set: (next) => set(next === "yes") },
                {
                  label: own.authCodeRequired,
                  options: [
                    { value: "yes", label: ask.withCode },
                    { value: "no", label: ask.withoutCode },
                  ],
                },
              ),
          ),
          ...Array.map(DomainExtra.literals, (extra) =>
            ticked(
              `extras.${extra}`,
              ask.price(domainExtra[extra]),
              {
                value: Option.fromUndefinedOr(extras[extra]),
                now: shared((one): number | null => one.extras[extra].price),
                said: (now) => (now === null ? ask.notOffered : Fields.amountsOf(words, standard).show(now)),
                start: null,
                set: (next) => ({
                  ...value,
                  extras: {
                    ...Struct.omit(extras, [extra]),
                    ...Option.match(next, { onNone: () => ({}), onSome: (price) => ({ [extra]: price }) }),
                  },
                }),
              },
              (cell) =>
                fields.optionalAmount(cell, standard, { label: ask.price(domainExtra[extra]), none: ask.notOffered }),
            ),
          ),
          fields.switched(
            {
              path: "years",
              value: value.years ?? null,
              set: (next) => (next === null ? Struct.omit(value, ["years"]) : { ...value, years: next }),
            },
            { label: own.longestPeriod, hint: ask.yearsHint, start: 10 },
            (cell) => h.div.class("unlabelled").children(fields.integer(cell, { label: own.longestPeriod })),
          ),
          fields.finish(words.messages.common.save, h.props.back),
        );
      };

      return h.div.children(
        currency !== undefined &&
          Loaded(
            h,
            words,
            AsyncResult.all({ choices: h.queries.choices, listed: h.queries.listed }),
            ({ choices, listed }) =>
              ChangeForm(h, {
                props: { subject: null, initial: { extensions: h.props.extensions }, success: ask.done },
                onEmit: { Sent: () => Message.Changed() },
                view: (form) =>
                  inputs(
                    form,
                    Array.filter(listed, ({ extension }) => Array.contains(h.props.extensions, extension)),
                    choices,
                    currency,
                  ),
              }),
          ),
      );
    },
  })
  .pipe(Component.provide([GetCatalogChoices.layer, ListExtensions.layer, ChangeThem.layer]));
