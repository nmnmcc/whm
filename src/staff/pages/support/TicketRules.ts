/** The rules by which wsctl does something with tickets, in the order in which it follows them. */
import { Array, Duration, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { GoingOn } from "#components/GoingOn";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { SortedTable } from "#components/SortedTable";
import { told } from "#components/Toasts";
import * as Toggle from "#components/Toggle";
import * as Wish from "#components/Wish";
import { Words } from "#components/Words";
import { TicketRuleId } from "#domain/Ids";
import { hitsDays, TicketRuleInput } from "#domain/TicketRules";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Doings } from "./Actions.ts";
import { ConditionLines } from "./Conditions.ts";
import { EditRule, offeredTo, offerings, offeringsLayer } from "./RuleForm.ts";

class ListRules extends UiHttpApi.QueryService<ListRules>()("staff/ListRules", {
  ...queries,
  group: "desk",
  endpoint: "rules",
}) {}
class ArrangeRules extends UiHttpApi.CommandService<ArrangeRules>()("staff/ArrangeRules", {
  ...commands,
  group: "desk",
  endpoint: "arrangeRules",
}) {}

/** Has a rule rest, or go on, without its form. */
const RuleSwitch = Toggle.make(
  "RuleSwitch",
  Schema.Struct({ id: TicketRuleId, rule: TicketRuleInput }),
  ({ id, rule }, enabled) => EditRule.make({ params: { id }, payload: { ...rule, enabled } }),
);

/** The order in which somebody has put them, until the server has it. */
const Order = Schema.Struct({ ids: Schema.optionalKey(Schema.Array(TicketRuleId)) });
const isId = Schema.is(TicketRuleId);

const Message = UiSchema.TaggedEnum({
  Moved: { ids: Schema.Array(TicketRuleId) },
  Arranged: {},
  Refused: { change: Order, before: Order, failure: Failure },
});

export const TicketRules = Html.component({
  name: "TicketRules",
  props: Schema.Struct({ route: StaffRoute.subset(["TicketRules"]) }),
  model: Wish.Wish(Order),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, going: GoingOn },
  queries: { ...offerings, rules: { query: ListRules, args: () => ({}) } },
})
  .make({
    init: () => Wish.none,
    update: {
      Moved: ($, { ids }) => {
        const change = { ids };
        const wish = Wish.wished({}, $.model, $.reads.going, change);
        return $.set(wish).run(
          ArrangeRules.make({ payload: ids }).pipe(
            Command.match({
              onSuccess: () => Message.Arranged(),
              onFailure: (failure) => Message.Refused({ change, before: wish.before, failure }),
            }),
          ),
        );
      },
      Arranged: ($) => Wish.granted($.model, $.reads.going),
      Refused: ($, { before, change, failure }) =>
        $.set(Wish.refused($.model, $.reads.going, change, before)).send(
          ToastProvider,
          told(explain(failure, $.reads.words)),
        ),
    },
    view: (h, wish) => {
      const { going, texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { format } = words;
      const { rules: own } = texts.support;
      const { colleagues, departments, groups, placeholders, products, rules: found, statuses } = h.queries;
      const add = { label: own.add, icon: "add" as const, href: StaffRoute.NewTicketRule.href() };
      const offers = offeredTo(visit, { colleagues, departments, groups, placeholders, products, statuses });
      const { ids = [] } = Wish.shown<typeof Order.Type>({}, wish, going);

      return Page(h, {
        props: { title: texts.titles.TicketRules },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), actions: [Opening(h, { props: add })] }),
            Loaded(h, words, AsyncResult.all({ rules: found, offered: offers }), ({ offered, rules }) =>
              SortedTable(h, words, {
                // One that somebody else has added meanwhile stands after those that were moved.
                rows: Array.dedupe([
                  ...Array.flatMap(ids, (id) => Array.filter(rules, (rule) => rule.id === id)),
                  ...rules,
                ]),
                key: ({ id }) => id,
                name: ({ name }) => name,
                onOrder: (keys) => Message.Moved({ ids: Array.filter(keys, isId) }),
                isOff: !visit.may("settings.change"),
                empty: { add },
                columns: [
                  {
                    name: own.name,
                    cell: ({ id, name }) =>
                      h.a.attr("href", StaffRoute.TicketRule.href({ params: { id } })).children(name),
                  },
                  {
                    name: own.when,
                    cell: ({ conditions }) => ConditionLines(h, h.reads, conditions, offered),
                  },
                  { name: own.does, cell: (rule) => Doings(h, h.reads, rule, offered) },
                  {
                    name: own.hits(format.duration(Duration.days(hitsDays))),
                    isNumber: true,
                    cell: ({ hits }) => format.number(hits),
                  },
                  {
                    name: own.lastHit,
                    isShort: true,
                    cell: ({ lastAt }) => (lastAt === null ? "–" : format.instantInShort(lastAt)),
                  },
                  {
                    name: own.enabled,
                    cell: ({ enabled, id, name, ...rule }) =>
                      RuleSwitch(h, {
                        key: id,
                        props: {
                          subject: {
                            id,
                            rule: { name, enabled, ...Struct.pick(rule, ["conditions", "does", "tells"]) },
                          },
                          id,
                          isOn: enabled,
                          isOff: !visit.may("settings.change"),
                          label: common.about(name, own.enabled),
                          isBare: true,
                          told: { on: own.switchedOn, off: own.switchedOff },
                        },
                      }),
                  },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([offeringsLayer, ListRules.layer, ArrangeRules.layer, EditRule.layer]));
