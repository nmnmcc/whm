/** What a rule would have done with the tickets of the past, before anybody saves it. Nothing happens to them. */
import { Array, Duration, pipe, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, IconButton } from "#components/Button";
import { BareSelect } from "#components/Control";
import { Loaded } from "#components/Loaded";
import { Figures, Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { TicketRuleId } from "#domain/Ids";
import { DepartmentView } from "#domain/Support";
import { type TicketRuleHits, TicketRuleTrial } from "#domain/TicketRules";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class TryRule extends UiHttpApi.QueryService<TryRule>()("staff/TryRule", {
  ...queries,
  group: "desk",
  endpoint: "tryRule",
}) {}

/** Over how many days a rule can be tried. */
const Span = Schema.Literals(["7", "30", "90"]);

/** How many tickets stand on a page. */
const each = 20;

const Message = UiSchema.TaggedEnum({
  Chosen: { days: Span },
  Tried: {},
  Turned: { page: Schema.Int },
});

export const RuleTrial = Html.component({
  name: "RuleTrial",
  props: Schema.Struct({
    /** The rule that is changed, for a comparison with what it says now. */
    ruleId: Schema.NullOr(TicketRuleId),
    /** What the form says, or null as long as something in it is wrong. */
    rule: Schema.NullOr(Schema.Struct(Struct.omit(TicketRuleTrial.fields, ["days", "ruleId"]))),
    departments: Schema.Array(DepartmentView),
  }),
  model: Schema.Struct({
    days: Span,
    /** What was tried the last time. What was changed since counts once it is tried again. */
    tried: Schema.NullOr(TicketRuleTrial),
    page: Schema.Int,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    hits: { query: TryRule, args: ({ model: { tried } }) => (tried === null ? undefined : { payload: tried }) },
  },
})
  .make({
    init: () => ({ days: "30", tried: null, page: 0 }),
    update: {
      Chosen: ($, { days }) => ({ ...$.model, days }),
      Tried: ({ model, props: { rule, ruleId } }) =>
        rule === null ? model : { ...model, page: 0, tried: { ...rule, ruleId, days: globalThis.Number(model.days) } },
      Turned: ($, { page }) => ({ ...$.model, page }),
    },
    view: (h, { days, page, tried }) => {
      const { texts, visit, words } = h.reads;
      const { departments, rule, ruleId } = h.props;
      const { common } = words.messages;
      const { format, translate } = words;
      const { rules, ticket: ownTicket, tickets: ticketTexts } = texts.support;
      const own = rules.trial;

      const shown = ({ count, countBefore, leftOut, mails, tickets }: TicketRuleHits) => {
        const hasLost = Array.some(tickets, ({ isHit }) => !isHit);
        const rows = pipe(tickets, Array.drop(page * each), Array.take(each));
        const turn = (icon: "left" | "right", label: string, to: number) =>
          IconButton(h, {
            icon,
            label,
            isOff: to < 0 || to * each >= tickets.length,
            onPress: Message.Turned({ page: to }),
          });
        return h.div.class("stack").children(
          Figures(h, [
            [own.hits, format.number(count)],
            [own.kept, ruleId === null ? null : format.number(countBefore)],
            [own.mails, format.number(mails)],
          ]),
          Array.isReadonlyArrayNonEmpty(leftOut) &&
            Facts(h, [[own.leftOut, format.list(Array.map(leftOut, (kind) => rules.condition[kind]))]]),
          Table(h, words, {
            rows,
            key: ({ id }) => id,
            empty: { add: null },
            columns: [
              {
                name: ticketTexts.subject,
                cell: ({ id, number, subject }) =>
                  h.div(
                    h.div(
                      visit.sees("Ticket")
                        ? h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject)
                        : subject,
                    ),
                    h.div.class("small faint").children(number),
                  ),
              },
              { name: ownTicket.customer, cell: ({ requester: { name } }) => name },
              {
                name: ticketTexts.department,
                cell: ({ departmentId }) =>
                  format.list(
                    Array.flatMap(departments, ({ id, name }) => (id === departmentId ? [translate(name)] : [])),
                  ),
              },
              // Those that only the saved version was about stand among them, once there is one.
              ...(hasLost ? [{ name: own.hits, cell: ({ isHit }: Hit) => (isHit ? own.wasHit : "–") }] : []),
              ...(ruleId === null ? [] : [{ name: own.kept, cell: ({ wasHit }: Hit) => (wasHit ? own.wasHit : "–") }]),
              { name: own.hitAt, isNumber: true, isBeside: true, cell: ({ hitAt }) => format.instantInShort(hitAt) },
              {
                name: own.firstReply,
                isNumber: true,
                cell: ({ answeredAt }) => (answeredAt === null ? "–" : format.instantInShort(answeredAt)),
              },
            ],
          }),
          tickets.length > each &&
            h.nav
              .class("pager")
              .attr("aria-label", common.pages)
              .children(turn("left", common.newest, page - 1), turn("right", common.older, page + 1)),
        );
      };

      return Part(
        h,
        {
          title: own.title,
          more: h.div.class("row").children(
            BareSelect(h, {
              id: h.id("days"),
              label: own.span,
              name: "days",
              isRequired: true,
              options: Array.map(Span.literals, (value) => ({
                value,
                label: own.days(format.duration(Duration.days(globalThis.Number(value)))),
              })),
              value: days,
              onPick: (picked) => Message.Chosen({ days: picked }),
            }),
            Button(h, { label: own.run, isOff: rule === null, onPress: Message.Tried() }),
          ),
        },
        h.div
          .attr("role", "status")
          .children(tried !== null && Loaded(h, words, h.queries.hits, (hits) => shown(hits))),
      );
    },
  })
  .pipe(Component.provide(TryRule.layer));

type Hit = TicketRuleHits["tickets"][number];
