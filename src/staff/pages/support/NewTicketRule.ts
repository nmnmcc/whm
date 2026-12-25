/** A rule for tickets that is made. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { noAction } from "#domain/Automation";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { offeredTo, offerings, offeringsLayer, ruleFields, ruleInput, ruleOf, valuesOf } from "./RuleForm.ts";

class AddRule extends UiHttpApi.CommandService<AddRule>()("staff/AddRule", {
  ...commands,
  group: "desk",
  endpoint: "addRule",
}) {}
const AddForm = Form.make("AddForm", {
  input: ruleInput,
  command: AddRule,
  args: (rule) => ({ payload: ruleOf(rule) }),
});

const blank = valuesOf({
  name: "",
  enabled: true,
  conditions: { needs: "all", of: [{ _tag: "Silence", isNot: false, minutes: 240, inWorkTime: false }] },
  does: { ...noAction, pinned: true },
  tells: { adminIds: [], department: false },
});

const Message = UiSchema.TaggedEnum({ Added: {} });
const { TicketRules: address } = Router.navigable(StaffRoute);

export const NewTicketRule = Html.component({
  name: "NewTicketRule",
  props: Schema.Struct({ route: StaffRoute.subset(["NewTicketRule"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: offerings,
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { colleagues, departments, groups, placeholders, products, statuses } = h.queries;
      return LoadedPage(
        h,
        words,
        offeredTo(visit, { colleagues, departments, groups, placeholders, products, statuses }),
        (offered) =>
          Page(h, {
            props: { title: texts.titles.NewTicketRule },
            view: (page) =>
              h.section.class("stack stack-l").children(
                Head(h, { title: page.title(h.h1) }),
                AddForm(h, {
                  props: { subject: null, initial: blank },
                  onEmit: { Sent: () => Message.Added() },
                  view: (form) => ruleFields(h, h.reads, form, offered, null),
                }),
              ),
          }),
      );
    },
  })
  .pipe(Component.provide([offeringsLayer, AddRule.layer]));
