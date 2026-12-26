/** The forms for a tax rule, and for all those of the European Union at once. */
import { Array, Option, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { PlaceForm } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import type { Address } from "#domain/Address";
import { Amount } from "#domain/Amount";
import { TaxRuleId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { Rate } from "#domain/Rate";
import type { SettingsForm } from "#domain/Settings";
import { charges } from "#domain/Tax";
import {
  MemberState,
  taxation,
  TaxRuleInput,
  type TaxRuleView,
  type UnionProposal,
  UnionRules,
} from "#domain/TaxRules";
import { paid } from "#domain/TaxTrial";
import { CountryCode } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { countries } from "#localization/Names";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";

const group = "setup";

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
class AddUnion extends UiHttpApi.CommandService<AddUnion>()("staff/AddUnionTaxRules", {
  ...commands,
  group,
  endpoint: "addUnionTaxRules",
}) {}

export const AddForm = Form.make("AddForm", {
  input: TaxRuleInput,
  command: AddTaxRule,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", TaxRuleId, {
  input: TaxRuleInput,
  command: EditTaxRule,
  args: (payload, id) => ({ params: { id }, payload }),
});
export const UnionForm = Form.make("UnionForm", {
  input: UnionRules,
  command: AddUnion,
  args: (payload) => ({ payload }),
});
export const layers = [AddTaxRule.layer, EditTaxRule.layer, AddUnion.layer] as const;

type Values = typeof TaxRuleInput.Encoded;
export const filled = Form.filled(TaxRuleInput);
export const blank: Values = {
  name: {},
  source: { _tag: "Fixed", rate: noNumber },
  country: null,
  area: null,
  level: 1,
};

/** What there is already, by which a rule is tried and a state is offered whose rate it can follow. */
export interface Around {
  readonly home: Pick<Address, "area" | "country"> | null;
  readonly currency: Currency;
  readonly rules: ReadonlyArray<TaxRuleView>;
  readonly settings: SettingsForm;
}

const isMemberState = Schema.is(MemberState);

/** In place of the code of a country: a rate that somebody enters, or the one of each country. */
const [entered, each] = ["entered", "each"] as const;

export const ruleFields = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  form: Fields.Parts<Values>,
  { currency, home, rules, settings }: Around,
) => {
  const own = setup.taxRules;
  const { format, language, translate } = words;
  const { common } = words.messages;
  const fields = Fields.of(h, words, form);
  const { area, country, level } = form.whole.value;
  const { path, set, value: source } = fields.cell("source");

  /** The rate that a state has here already. That of another one is only known once it was asked for. */
  const rateNow =
    source._tag === "Fixed"
      ? Option.some(source.rate)
      : pipe(
          Array.findFirst(rules, (rule) => rule.source._tag === "Published" && rule.source.country === source.country),
          Option.map(({ rate }) => rate),
        );
  const follows = source._tag === "Fixed" ? null : source.country;
  /** Its own rate and the one of the operator, as far as anybody publishes them. */
  const offered = area === null ? Array.dedupe(Array.filter([country, home?.country, follows], isMemberState)) : [];

  /** What a person there would pay for something that costs a hundred, by the rule as it stands in the form. */
  const trial = () => {
    const draft = Option.flatMap(rateNow, (entry) =>
      Option.all({
        rate: Schema.decodeOption(Rate)(entry),
        rule: Schema.decodeOption(TaxRuleInput)({ ...form.whole.value, source: { _tag: "Fixed", rate: entry } }),
      }),
    );
    if (Option.isNone(draft)) return null;
    const { rate, rule } = draft.value;
    const at = rule.country ?? home?.country;
    if (at === undefined) return null;
    const price = Amount.make(100 * 10 ** currency.decimals);
    const money = (amount: Amount) => format.money({ amount, currency });
    const { policy, totals } = paid(
      // It comes before those that are there, so that it counts and not the one whose place it takes.
      taxation([{ ...rule, rate }, ...rules], { ...settings, taxes: true, companyAddress: home }, {}),
      { country: at, kind: "person", area: rule.area ?? "" },
      price,
    );
    return h.section
      .class("stack")
      .children(
        h.h3(own.trial),
        Facts(h, [
          [own.net, money(totals.subtotal)],
          ...Array.map(
            charges(policy, [{ amount: price, taxable: true }], translate, totals),
            (tax) => [`${tax.name} ${format.rate(tax.rate)}`, money(tax.amount)] as const,
          ),
          [own.total, h.strong(money(totals.total))],
        ]),
      );
  };

  const region = { path: "area", value: area, set: (next: string | null) => ({ ...form.whole.value, area: next }) };
  /** The areas of another country have other codes, and its state another rate. */
  const moved = (next: string | null): Values => ({
    ...form.whole.value,
    country: next,
    area: null,
    source:
      follows !== null && follows === country
        ? next !== null && isMemberState(next)
          ? { _tag: "Published", country: next }
          : { _tag: "Fixed", rate: noNumber }
        : source,
  });

  return fields.form(
    PlaceForm(h, {
      props: { country: Schema.decodeUnknownOption(CountryCode)(country), language },
      view: ({ codes, place }) =>
        h.div.class("columns").children(
          fields.optionalSelect(
            { path: "country", value: country, set: moved },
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
                      options: Array.map(areas, ({ code, name: label }) => ({ value: code, label })),
                    })
                  : fields.optionalText(region, { label: own.area }),
            }),
          ),
        ),
    }),
    h.div.class("columns").children(
      Array.isReadonlyArrayNonEmpty(offered) &&
        fields.select(
          {
            path,
            value: follows ?? entered,
            set: (next) =>
              set(
                next === entered
                  ? { _tag: "Fixed", rate: Option.getOrElse(rateNow, () => noNumber) }
                  : { _tag: "Published", country: next },
              ),
          },
          {
            label: own.source,
            options: [
              { value: entered, label: own.fixed },
              ...Array.map(offered, (code) => ({ value: code, label: own.publishedIn(format.country(code)) })),
            ],
          },
        ),
      source._tag === "Fixed" &&
        fields.rate(
          { path: `${path}.rate`, value: source.rate, set: (rate) => set({ ...source, rate }) },
          { label: own.rate },
        ),
    ),
    fields.translated(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
    fields.radios(
      {
        path: "level",
        value: level === 1 ? "1" : "2",
        set: (next) => ({ ...form.whole.value, level: next === "1" ? 1 : 2 }),
      },
      {
        label: own.level,
        options: [
          { value: "1", label: own.first },
          { value: "2", label: own.second },
        ],
      },
    ),
    trial(),
    fields.finish(common.save, StaffRoute.TaxRules.href()),
  );
};

/** The form that adds the rules that the European Union still lacks. */
export const unionFields = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  form: Fields.Parts<typeof UnionRules.Encoded>,
  { missing, home }: { readonly missing: typeof UnionProposal.Type; readonly home: string | null },
) => {
  const own = setup.taxRules;
  const { format } = words;
  const fields = Fields.of(h, words, form);
  const { rateOf } = form.whole.value;
  return fields.form(
    home !== null &&
      isMemberState(home) &&
      fields.radios(
        {
          path: "rateOf",
          value: rateOf ?? each,
          set: (next) => ({ ...form.whole.value, rateOf: next === each ? null : next }),
        },
        {
          label: own.rate,
          options: [
            { value: each, label: own.ofDestination },
            { value: home, label: own.publishedIn(format.country(home)) },
          ],
        },
      ),
    fields.translated(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
    Facts(h, [
      [own.unionMissing, format.list(Array.map(countries(format, missing.countries), ({ label }) => label))],
      [own.unionUntaxed, Array.isReadonlyArrayNonEmpty(missing.areas) && own.unionAreas],
    ]),
    fields.finish(
      own.unionAdd(format.count(missing.countries.length + missing.areas.length)),
      StaffRoute.TaxRules.href(),
    ),
  );
};
