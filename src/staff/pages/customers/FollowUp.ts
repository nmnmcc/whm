import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Status, Facts } from "#components/Show";
import { Words } from "#components/Words";
import { FollowUpId } from "#domain/Ids";
import { Language } from "#domain/Language";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { draftLayers } from "../setup/Drafts.ts";
import { conditionLayers, CustomerFacts, GetChoices, serviceFacts } from "./Conditions.ts";
import { EditFollowUp, EditForm, filled, FollowUpInputs } from "./FollowUpForm.ts";
import { Opened, Written } from "./Writing.ts";

const group = "followUps";

class GetFollowUp extends UiHttpApi.QueryService<GetFollowUp>()("staff/GetFollowUp", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class RemoveFollowUp extends UiHttpApi.CommandService<RemoveFollowUp>()("staff/RemoveFollowUp", {
  ...commands,
  group,
  endpoint: "remove",
}) {}

const RemoveButton = Action.make("RemoveButton", FollowUpId, {
  command: RemoveFollowUp,
  args: (id) => ({ params: { id } }),
});

const { FollowUps: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {}, Chosen: { language: Language } });

export const FollowUp = Html.component({
  name: "FollowUp",
  props: Schema.Struct({ route: StaffRoute.subset(["FollowUp"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    followUp: { query: GetFollowUp, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
      Chosen: (_, { language }) => language,
    },
    view: (h, opened) => {
      const writes = { opened, onSelect: (language: Language) => Message.Chosen({ language }) };
      const { texts, visit, words } = h.reads;
      const { campaigns, customers } = texts;
      const own = campaigns.followUps;
      const { common } = words.messages;
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ followUp: h.queries.followUp, choices: h.queries.choices }),
        ({ choices, followUp }) => {
          const { moment } = followUp.conditions;
          return Page(h, {
            props: { title: followUp.name },
            view: (page) =>
              h.section
                .key(followUp.id)
                .class("stack")
                .children(
                  Head(h, {
                    title: page.title(h.h1),
                    actions: [
                      RemoveButton(h, {
                        props: {
                          subject: followUp.id,
                          label: common.remove,
                          look: "bad",
                          doubt: { question: texts.campaigns.question(followUp.name), consequence: own.consequence },
                        },
                        onEmit: { Done: () => Message.Removed() },
                      }),
                    ],
                  }),
                  // Whoever may not change it reads it, as a form that nobody can use would only be in the way.
                  visit.may("customers.change")
                    ? EditForm(h, {
                        props: { subject: followUp.id, initial: filled(followUp) },
                        view: (form) => FollowUpInputs(h, words, texts, form, choices, writes),
                      })
                    : h.div
                        .class("stack")
                        .children(
                          h.p(
                            own.when[moment._tag](words.format.count(moment.days)),
                            " ",
                            followUp.enabled ? Status(h, "good", own.enabled) : Status(h, "quiet", own.off),
                          ),
                          "of" in moment && Facts(h, serviceFacts(words, texts, moment.of, choices)),
                          h.h2(campaigns.conditions),
                          CustomerFacts(h, words, texts, followUp.conditions.customers, choices),
                          followUp.isMarketing && h.p(customers.mailing.marketingHint),
                          h.h2(campaigns.mail),
                          ...Written(h, followUp.draft),
                        ),
                ),
          });
        },
      );
    },
  })
  .pipe(
    Component.provide([
      GetFollowUp.layer,
      EditFollowUp.layer,
      RemoveFollowUp.layer,
      ...conditionLayers,
      ...draftLayers,
    ]),
  );
