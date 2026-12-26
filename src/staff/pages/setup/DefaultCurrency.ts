/** Another currency takes the place of the default one: which amounts are converted, and the code to confirm it. */
import { Array, Equal, Number, Option, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Figures, Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CurrencyView } from "#domain/Currencies";
import { converting, inAnother } from "#domain/OwnAmount";
import { fitting } from "#domain/Problem";
import { SettingsForm } from "#domain/Settings";
import { RuleName } from "#domain/SettingsVersions";
import { CurrencyCode } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ValueLines } from "../../Values.ts";
import { GetSettings } from "./Parts.ts";
import { valueIn } from "./RuleValues.ts";

const group = "setup";

class MakeStandard extends UiHttpApi.CommandService<MakeStandard>()("staff/MakeStandard", {
  ...commands,
  group,
  endpoint: "makeStandard",
}) {}
class CountOwnAmounts extends UiHttpApi.QueryService<CountOwnAmounts>()("staff/CountOwnAmounts", {
  ...queries,
  group,
  endpoint: "ownAmounts",
}) {}

/** Whoever does it writes the code of the currency once more. */
const Confirmation = Schema.Struct({ code: CurrencyCode, typed: Schema.String }).check(
  fitting("typed", "confirmed", ({ code, typed }) => typed === code),
);

const StandardForm = Form.make("StandardForm", {
  input: Confirmation,
  command: MakeStandard,
  args: ({ code }) => ({ params: { code } }),
});

const { Currencies: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Done: {} });

const inOther = inAnother(SettingsForm);

export const DefaultCurrency = Html.component({
  name: "DefaultCurrency",
  props: Schema.Struct({ from: CurrencyView, to: CurrencyView }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    amounts: { query: CountOwnAmounts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Done: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { permissions, settings: labels, setup } = texts;
      const own = setup.currencies;
      const { format } = words;
      const { from, to } = h.props;
      const needed = AsyncResult.all({ amounts: h.queries.amounts, settings: h.queries.settings });

      /** The rules with amounts, as they are and as they would be. */
      const converted = (settings: SettingsForm) => {
        const now = valueIn(words, texts, { currencies: [from], departments: [] });
        const next = valueIn(words, texts, { currencies: [to], departments: [] });
        const after = Option.getOrElse(inOther(settings, converting(from, to)), () => settings);
        return pipe(
          RuleName.literals,
          Array.map((rule) => ({ rule, before: now(rule, settings), after: next(rule, after) })),
          Array.filter((row) => !Equal.equals(row.before, row.after)),
        );
      };

      return h.div.class("stack stack-l").children(
        Figures(h, [
          [own.standard, `${from.code} → ${to.code}`],
          [own.rate, format.decimal(Number.round(to.rate, 6))],
        ]),
        Loaded(h, words, needed, ({ amounts, settings }) =>
          h.div.class("stack stack-l").children(
            Part(
              h,
              { title: own.converted },
              Table(h, words, {
                rows: converted(settings),
                key: ({ rule }) => rule,
                empty: { add: null },
                isFixed: true,
                columns: [
                  { name: setup.versions.rule, cell: ({ rule }) => labels.setting[rule].label },
                  { name: permissions.before, isNumber: true, cell: ({ before }) => ValueLines(h, before) },
                  { name: permissions.after, isNumber: true, cell: ({ after }) => ValueLines(h, after) },
                ],
              }),
            ),
            Array.isReadonlyArrayNonEmpty(amounts) &&
              Table(h, words, {
                rows: amounts,
                key: ({ place }) => place,
                empty: { add: null },
                columns: [
                  { name: own.alsoConverted, cell: ({ place }) => own.places[place] },
                  { name: own.count, isNumber: true, cell: ({ count }) => format.number(count) },
                ],
              }),
          ),
        ),
        StandardForm(h, {
          props: { subject: null, initial: { code: to.code, typed: "" } },
          onEmit: { Sent: () => Message.Done() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, ...typed } = fields.cell("typed");
            return fields.form(
              fields.text({ ...typed, set: (text) => set(String.toUpperCase(text)) }, { label: own.confirm(to.code) }),
              fields.finish(own.makeStandard, StaffRoute.Currencies.href(), "bad"),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetSettings.layer, CountOwnAmounts.layer, MakeStandard.layer]));
