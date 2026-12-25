/** The form of a rule for tickets: what it is about, what it does, and a trial with the tickets of the past. */
import { Array, Layer, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { doesSomething, noAction } from "#domain/Automation";
import type { TicketRuleId } from "#domain/Ids";
import { TicketConditions } from "#domain/TicketConditions";
import { TicketRuleInput } from "#domain/TicketRules";

import { commands } from "../../Client.ts";
import type { Reader } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { ListProducts } from "../catalog/Parts.ts";
import { ListGroups } from "../customers/Groups.ts";
import { Deed, DeedRows, deedsOf } from "./Actions.ts";
import {
  ConditionFields,
  conditionOf,
  ConditionRow,
  departmentIn,
  firstCondition,
  type Offers,
  rowOf,
  type Told,
} from "./Conditions.ts";
import { choices, choicesLayer } from "./Desk.ts";
import { RuleTrial } from "./RuleTrial.ts";

export class EditRule extends UiHttpApi.CommandService<EditRule>()("staff/EditRule", {
  ...commands,
  group: "desk",
  endpoint: "editRule",
}) {}

interface Read {
  readonly reads: { readonly visit: Reader };
}

/** All that conditions and actions can name. Whoever may not see products or groups is not asked for them. */
export const offerings = {
  ...choices,
  products: {
    query: ListProducts,
    args: ({ reads: { visit } }: Read) => (visit.sees("Products") ? {} : undefined),
  },
  groups: {
    query: ListGroups,
    args: ({ reads: { visit } }: Read) => (visit.sees("CustomerGroups") ? {} : undefined),
  },
} as const;
export const offeringsLayer = Layer.mergeAll(choicesLayer, ListProducts.layer, ListGroups.layer);

/** What of it is there for whoever looks. Nothing is waited for that they are not told. */
export const offeredTo = <E>(
  visit: Reader,
  { groups, products, ...others }: { readonly [K in keyof Offers]: AsyncResult.AsyncResult<Offers[K], E> },
): AsyncResult.AsyncResult<Offers, E> =>
  AsyncResult.all({
    ...Struct.pick(others, ["colleagues", "departments", "placeholders", "statuses"]),
    groups: visit.sees("CustomerGroups") ? groups : AsyncResult.success([]),
    products: visit.sees("Products") ? products : AsyncResult.success([]),
  });

/** A rule as a form holds it: times as one says them, and a row for each thing that it does. */
const RuleValues = Schema.Struct({
  ...TicketRuleInput.fields,
  conditions: Schema.Struct({
    ...TicketConditions.fields,
    of: Schema.Array(ConditionRow).check(Schema.isMaxLength(20)),
  }),
  shown: Schema.Array(Deed),
}).check(
  Schema.makeFilter(({ shown }) => Array.isReadonlyArrayNonEmpty(shown) || { path: ["shown"], issue: "an action" }, {
    problem: { _tag: "Misshapen", shape: "some_action" },
  }),
  // A row that says nothing yet was opened for something.
  Schema.makeFilter(
    ({ does, shown, tells }) => {
      const empty = Array.filter(shown, (deed) =>
        deed === "tells"
          ? !tells.department && Array.isReadonlyArrayEmpty(tells.adminIds)
          : !doesSomething({ ...noAction, [deed]: does[deed] }),
      );
      return Array.map(empty, (deed) => ({ path: deed === "tells" ? [deed] : ["does", deed], issue: "something" }));
    },
    { problem: { _tag: "Missing" } },
  ),
);
type Values = typeof RuleValues.Encoded;

/** What a form says at first about a rule that is there, or about a new one. */
export const valuesOf = ({
  conditions: { needs, of },
  does,
  enabled,
  name,
  tells,
}: typeof TicketRuleInput.Encoded) => ({
  name,
  enabled,
  conditions: { needs, of: Array.map(of, rowOf) },
  does,
  tells,
  shown: deedsOf({ does, tells }),
});

const conditionsOf = ({ needs, of }: (typeof RuleValues.Type)["conditions"]): TicketConditions => ({
  needs,
  of: Array.map(of, conditionOf),
});

/** For the forms of a rule: what they hold, and what they send. */
export const ruleInput = RuleValues;
export const ruleOf = ({ conditions, does, enabled, name, tells }: typeof RuleValues.Type): TicketRuleInput => ({
  name,
  enabled,
  conditions: conditionsOf(conditions),
  does,
  tells,
});

/** What can be tried before all of the form is right: a rule needs no name for that, and not even an action. */
const readAttempt = Schema.decodeOption(Schema.Struct(Struct.pick(RuleValues.fields, ["conditions", "does", "tells"])));

/** The fields of a rule, with its trial below them. */
export const ruleFields = <M>(
  h: Html.H<M>,
  told: Told & { readonly visit: Reader & { readonly may: (permission: "support") => boolean } },
  form: Fields.Parts<Values>,
  offered: Offers,
  /** The rule that is changed, unless it is a new one. */
  ruleId: TicketRuleId | null,
) => {
  const { texts, visit, words } = told;
  const own = texts.support.rules;
  const fields = Fields.of(h, words, form);
  const conditions = fields.cell("conditions");
  const before = departmentIn(conditions.value);
  /** The field that a rule sets is one of its only department, unless it moves the tickets elsewhere. */
  const about = (next: Values["conditions"]): Values => {
    const { does, shown, ...rule } = form.whole.value;
    const isSame = does.departmentId !== null || departmentIn(next) === before;
    return {
      ...rule,
      conditions: next,
      does: isSame ? does : { ...does, field: null },
      shown: isSame ? shown : Array.filter(shown, (deed) => deed !== "field"),
    };
  };
  const rows: Form.Cell<Values["conditions"]["of"], Values> = {
    path: `${conditions.path}.of`,
    value: conditions.value.of,
    set: (of) => about({ ...conditions.value, of }),
  };
  return fields.sheet(
    h.section
      .class("stack")
      .children(
        fields.text(fields.cell("name"), { label: own.name }),
        fields.checkbox(fields.cell("enabled"), { label: own.enabled, isSwitch: true }),
      ),
    h.section.class("rule-part").children(
      Part(
        h,
        {
          title: own.when,
          more: h.div.class("unlabelled").children(
            fields.select(
              {
                path: `${conditions.path}.needs`,
                value: conditions.value.needs,
                set: (needs) => about({ ...conditions.value, needs }),
              },
              {
                label: own.needs,
                options: [
                  { value: "all", label: own.needing.all },
                  { value: "any", label: own.needing.any },
                ],
              },
            ),
          ),
        },
        h.div.class("unlabelled").children(
          fields.added(
            rows,
            {
              label: own.when,
              entry: (cell) => ConditionFields(h, told, form, offered, cell),
            },
            h.div(fields.changes(own.addCondition, Form.added(rows, firstCondition), "add")),
          ),
        ),
      ),
    ),
    h.section
      .class("rule-part")
      .children(
        Part(
          h,
          { title: own.does },
          h.div
            .class("unlabelled")
            .children(DeedRows(h, told, form, offered, before, (doing) => ({ ...form.whole.value, ...doing }))),
        ),
      ),
    visit.may("support") &&
      RuleTrial(h, {
        props: {
          ruleId,
          rule: Option.getOrNull(
            Option.map(readAttempt(form.whole.value), (attempt) => ({
              ...attempt,
              conditions: conditionsOf(attempt.conditions),
            })),
          ),
          departments: offered.departments,
        },
      }),
    ruleId === null ? fields.finish(words.messages.common.save, StaffRoute.TicketRules.href()) : fields.save(),
  );
};
