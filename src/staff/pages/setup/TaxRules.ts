import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { PlaceForm } from "#components/Address";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { TaxRuleId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
import { canFollow, TaxRuleInput, type TaxRuleView } from "#domain/TaxRules";
import { CountryCode } from "#domain/Text";
import { countries } from "#localization/Names";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetSettings } from "./Parts.ts";

const group = "setup";

class ListTaxRules extends UiHttpApi.QueryService<ListTaxRules>()("staff/ListTaxRules", {
  ...queries,
  group,
  endpoint: "taxRules",
}) {}
class AddTaxRule extends UiHttpApi.CommandService<AddTaxRule>()("staff/AddTaxRule", {
  ...commands,
  group,
  endpoint: "addTaxRule",
}) {}
class EditTaxRule extends UiHttpApi.CommandService<EditTaxRule>()("staff/EditTaxRule", {
  ...commands,
  group,
  endpoint: "editTaxRule",
}) {}
class RemoveTaxRule extends UiHttpApi.CommandService<RemoveTaxRule>()("staff/RemoveTaxRule", {
  ...commands,
  group,
  endpoint: "removeTaxRule",
}) {}

const AddForm = Form.make("AddForm", {
  input: TaxRuleInput,
  command: AddTaxRule,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", TaxRuleId, {
  input: TaxRuleInput,
  command: EditTaxRule,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(TaxRuleInput);
type Values = typeof TaxRuleInput.Encoded;

const RemoveButton = Action.make("RemoveButton", TaxRuleId, {
  command: RemoveTaxRule,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const { TaxRules: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const TaxRules = Html.component({
  name: "TaxRules",
  props: Schema.Struct({ route: StaffRoute.subset(["TaxRules"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    rules: { query: ListTaxRules, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.taxRules;
      const { format, language } = words;
      const { common } = words.messages;
      const levels = { 1: own.first, 2: own.second };

      const inputs = (form: Fields.Parts<Values>) => {
        const fields = Fields.of(h, words, form);
        const { area, country, level } = form.whole.value;
        // Only the rates of whole countries are published.
        const region = {
          path: "area",
          value: area,
          set: (next: string | null) => ({ ...form.whole.value, area: next, follows: false }),
        };
        return fields.form(
          fields.translated(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
          fields.rate(fields.cell("rate"), { label: own.rate }),
          PlaceForm(h, {
            props: { country: Schema.decodeUnknownOption(CountryCode)(country), language },
            view: ({ codes, place }) =>
              h.div.class("stack").children(
                fields.optionalSelect(
                  {
                    path: "country",
                    value: country,
                    // The areas of another country have other codes.
                    set: (next) => ({ ...form.whole.value, country: next, area: null, follows: false }),
                  },
                  { label: common.country, none: own.everywhere, options: countries(format, codes) },
                ),
                pipe(
                  place,
                  Option.filter(({ parts }) => area !== null || Array.some(parts, ({ part }) => part === "area")),
                  Option.match({
                    onNone: () => null,
                    onSome: ({ areas }) =>
                      Array.isReadonlyArrayNonEmpty(areas)
                        ? fields.optionalSelect(region, {
                            label: own.area,
                            none: own.wholeCountry,
                            options: Array.map(areas, ({ code, name }) => ({ value: code, label: name })),
                          })
                        : fields.optionalText(region, { label: own.area }),
                  }),
                ),
              ),
          }),
          canFollow({ area, country }) &&
            fields.checkbox(fields.cell("follows"), { label: own.follows, hint: own.followsHint }),
          fields.select(
            {
              path: "level",
              value: level === 1 ? "1" : "2",
              set: (next) => ({ ...form.whole.value, level: next === "1" ? 1 : 2 }),
            },
            {
              label: own.level,
              hint: own.levelHint,
              options: [
                { value: "1", label: levels[1] },
                { value: "2", label: levels[2] },
              ],
            },
          ),
          fields.finish(common.save, StaffRoute.TaxRules.href()),
        );
      };

      const placeOf = ({ area, country, id }: TaxRuleView) =>
        country === null
          ? own.everywhere
          : h.div.children(
              h.div(format.country(country)),
              area !== null &&
                PlaceForm(h, {
                  key: id,
                  props: { country: Option.some(country), language },
                  view: ({ place }) =>
                    h.div.class("faint small").children(
                      pipe(
                        place,
                        Option.flatMap(({ areas }) => Array.findFirst(areas, ({ code }) => code === area)),
                        Option.match({ onNone: () => area, onSome: ({ name }) => name }),
                      ),
                    ),
                }),
            );

      const areOff = Option.exists(AsyncResult.value(h.queries.settings), ({ taxes }) => !taxes);

      return Page(h, {
        props: { title: titles.TaxRules },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.TaxRules.href({ search: { edit: "new" } }),
            }),
            areOff &&
              h.p
                .class("notice notice-warn")
                .children(
                  own.areOff,
                  " ",
                  h.a.attr("href", StaffRoute.Settings.href({ params: { section: "taxes" } })).children(own.switchOn),
                ),
            h.p
              .class("faint")
              .children(own.intro, " ", h.a.attr("href", StaffRoute.UnionTaxRules.href()).children(own.union)),
            Loaded(h, words, h.queries.rules, (rules) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, rules, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: { name: {}, rate: noNumber, country: null, area: null, level: 1, follows: false },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (rule) =>
                      EditForm(h, {
                        props: { subject: rule.id, initial: filled(rule) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: rules,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name }) =>
                        h.a
                          .attr("href", StaffRoute.TaxRules.href({ search: { edit: id } }))
                          .children(words.translate(name)),
                    },
                    { name: own.place, cell: placeOf },
                    { name: own.level, cell: ({ level }) => levels[level] },
                    {
                      name: own.rate,
                      isNumber: true,
                      cell: ({ follows, rate }) =>
                        h.div.children(
                          format.rate(rate),
                          follows && h.div.class("faint small").children(own.isFollowing),
                        ),
                    },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "plain",
                            doubt: {
                              question: catalog.question(words.translate(name)),
                              consequence: catalog.consequence,
                            },
                          },
                        }),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListTaxRules.layer,
      GetSettings.layer,
      AddTaxRule.layer,
      EditTaxRule.layer,
      RemoveTaxRule.layer,
    ]),
  );
