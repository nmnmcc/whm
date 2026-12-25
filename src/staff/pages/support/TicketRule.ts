/** A rule for tickets: what it is about, what it does, and a trial of what somebody changes. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { TicketRuleId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { EditRule, offeredTo, offerings, offeringsLayer, ruleFields, ruleInput, ruleOf, valuesOf } from "./RuleForm.ts";

class GetRule extends UiHttpApi.QueryService<GetRule>()("staff/GetRule", {
  ...queries,
  group: "desk",
  endpoint: "rule",
}) {}
class RemoveRule extends UiHttpApi.CommandService<RemoveRule>()("staff/RemoveRule", {
  ...commands,
  group: "desk",
  endpoint: "removeRule",
}) {}

const EditForm = Form.about("EditForm", TicketRuleId, {
  input: ruleInput,
  command: EditRule,
  args: (rule, id) => ({ params: { id }, payload: ruleOf(rule) }),
});
const RemoveButton = Action.make("RemoveButton", TicketRuleId, {
  command: RemoveRule,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
  backTo: () => StaffRoute.TicketRules.href(),
});

export const TicketRule = Html.component({
  name: "TicketRule",
  props: Schema.Struct({ route: StaffRoute.subset(["TicketRule"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ...offerings,
    rule: { query: GetRule, args: ({ props: { route } }) => ({ params: route.params }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { colleagues, departments, groups, placeholders, products, rule: wanted, statuses } = h.queries;
      const offers = offeredTo(visit, { colleagues, departments, groups, placeholders, products, statuses });
      return LoadedPage(h, words, AsyncResult.all({ rule: wanted, offered: offers }), ({ offered, rule }) =>
        Page(h, {
          props: { title: rule.name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  RemoveButton(h, {
                    props: {
                      subject: rule.id,
                      label: words.messages.common.remove,
                      doubt: { question: texts.support.rules.question(rule.name) },
                    },
                  }),
                ],
              }),
              EditForm(h, {
                key: rule.id,
                props: { subject: rule.id, initial: valuesOf(rule) },
                view: (form) => ruleFields(h, h.reads, form, offered, rule.id),
              }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([offeringsLayer, GetRule.layer, EditRule.layer, RemoveRule.layer]));
