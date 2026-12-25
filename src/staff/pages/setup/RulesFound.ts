/** The rules whose name has what somebody looks for, wherever they are set. What is simple is changed right there. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { inputOf } from "#domain/RuleInputs";
import { type RuleUnit, sectionOf, SettingsForm } from "#domain/Settings";
import { RuleName } from "#domain/SettingsVersions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { type Line, ValueLines } from "../../Values.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { GetSettings, GetSettingsDraft } from "./Parts.ts";
import { isGuardedRule, placeOf } from "./Publishing.ts";
import { valueIn } from "./RuleValues.ts";
import { DraftSafeguards, DraftSettings, filled, type Values } from "./SectionForm.ts";

const changed = (rules: SettingsForm, _: unknown, known: Values) => {
  const now = filled(rules);
  return {
    payload: Struct.pick(
      rules,
      Array.filter(RuleName.literals, (rule) => !Equal.equals(now[rule], known[rule])),
    ),
  };
};
const Nothing = Schema.Struct({});
const UsualRules = Form.about("UsualRules", Nothing, { input: SettingsForm, command: DraftSettings, args: changed });
/** Whoever may change everything changes the safeguards among the others. */
const AllRules = Form.about("AllRules", Nothing, { input: SettingsForm, command: DraftSafeguards, args: changed });

/** What stands behind a number, if its name does not say it. */
const unitOf = ({ setup }: StaffTexts, { format }: Wording, unit: RuleUnit, value: number): string | undefined => {
  const { megabytes, units } = setup.settings;
  const count = format.count(value);
  return {
    days: units.days(count),
    hours: units.hours(count),
    months: units.months(count),
    megabytes,
    // The field for an amount names the currency.
    money: undefined,
    named: undefined,
  }[unit];
};

const textOf = (lines: ReadonlyArray<Line>): string =>
  Array.join(
    Array.map(lines, (line) => ("text" in line ? line.text : "")),
    ", ",
  );

export const RulesFound = Html.component({
  name: "RulesFound",
  props: Schema.Struct({ rules: Schema.Array(RuleName) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { permissions, setup } = texts;
      const { hub, versions } = setup;
      const { common } = words.messages;
      const { rules } = h.props;
      const [currency] = visit.site.currencies;
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const valueOf = valueIn(words, texts, { currencies: visit.site.currencies, departments });
      const needed = AsyncResult.all({ draft: h.queries.draft, settings: h.queries.settings });
      const labelOf = (rule: RuleName) => texts.settings.setting[rule].label;

      return Loaded(h, words, needed, ({ draft, settings }) => {
        const wanted = { ...settings, ...draft.rules };
        const before = filled(settings);

        /** What changes a rule, or what it is set to where that takes a form of its own. */
        const controlOf = (fields: Fields.Fields<never, Values>, rule: RuleName) => {
          const { path, set, value } = fields.cell(rule);
          const label = labelOf(rule);
          const input = Option.getOrNull(Option.filter(inputOf(rule), () => visit.may("all") || !isGuardedRule(rule)));
          const alone = h.div.class("cell-field");
          if (input?._tag === "Flag")
            return fields.rowSwitch(
              { path, value: value === true ? true : null, set: (isOn) => set(isOn === true) },
              { label, start: true },
            );
          if (input?._tag === "Choice" && typeof value === "string") {
            const options = Array.map(input.choices, (choice) => ({
              value: choice,
              label: textOf(valueOf(rule, { ...wanted, [rule]: choice })),
            }));
            return alone.children(fields.select({ path, value, set }, { label, options }));
          }
          if (input?._tag === "Count" && (value === null || typeof value === "number")) {
            const { isOptional, unit } = input;
            const none = setup.isOff;
            if (unit !== "money") {
              const said = { label, unit: unitOf(texts, words, unit, value ?? 0) };
              return alone.children(
                value === null || isOptional
                  ? fields.optionalInteger({ path, value, set }, { ...said, none })
                  : fields.integer({ path, value, set }, said),
              );
            }
            if (currency !== undefined)
              return alone.children(
                value === null || isOptional
                  ? fields.optionalAmount({ path, value, set }, currency, { label, none })
                  : fields.amount({ path, value, set }, currency, { label }),
              );
          }
          return ValueLines(h, valueOf(rule, wanted));
        };

        return (visit.may("all") ? AllRules : UsualRules)(h, {
          props: { subject: {}, initial: filled(wanted) },
          view: (form) => {
            const fields = Fields.of(h, words, form, "rows");
            const { cell } = fields;
            return fields.sheet(
              Part(
                h,
                { title: hub.fields(words.format.count(rules.length)) },
                Table(h, words, {
                  rows: rules,
                  empty: { add: null },
                  key: (rule) => rule,
                  columns: [
                    {
                      name: versions.rule,
                      cell: (rule) =>
                        h.a
                          .attr("href", StaffRoute.Settings.href({ params: { section: sectionOf[rule] } }))
                          .children(labelOf(rule)),
                    },
                    { name: hub.value, cell: (rule) => controlOf(fields, rule) },
                    { name: versions.place, isBeside: true, cell: (rule) => placeOf(texts, rule) },
                    {
                      name: permissions.before,
                      cell: (rule) =>
                        Equal.equals(cell(rule).value, before[rule])
                          ? null
                          : h.div
                              .class("row")
                              .children(
                                ValueLines(h, valueOf(rule, settings)),
                                fields.changes(common.undo, cell(rule).set(before[rule])),
                              ),
                    },
                  ],
                }),
              ),
              fields.save(),
            );
          },
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetSettings.layer,
      GetSettingsDraft.layer,
      ListDepartments.layer,
      DraftSettings.layer,
      DraftSafeguards.layer,
    ]),
  );
