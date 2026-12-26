import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { anyCustomer } from "#domain/Conditions";
import { Language } from "#domain/Language";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { blankDraft, draftLayers } from "../setup/Drafts.ts";
import { conditionLayers, GetChoices } from "./Conditions.ts";
import { AddFollowUp, AddForm, FollowUpInputs } from "./FollowUpForm.ts";
import { LookAhead } from "./FollowUpOutlook.ts";
import { Opened } from "./Writing.ts";

const { Mailings: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: {}, Chosen: { language: Language } });

export const NewFollowUp = Html.component({
  name: "NewFollowUp",
  props: Schema.Struct({ route: StaffRoute.subset(["NewFollowUp"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { choices: { query: GetChoices, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      Added: ($) => $.run(list.push().pipe(Command.asNoop)),
      Chosen: (_, { language }) => language,
    },
    view: (h, opened) => {
      const writes = { opened, onSelect: (language: Language) => Message.Chosen({ language }) };
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.NewFollowUp },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.choices, (choices) =>
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    name: "",
                    enabled: true,
                    conditions: { moment: { _tag: "Registered", days: 7 }, customers: anyCustomer },
                    draft: { [words.house]: blankDraft },
                    isMarketing: false,
                  },
                },
                onEmit: { Sent: () => Message.Added() },
                view: (form) => FollowUpInputs(h, words, texts, form, choices, writes, null),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([AddFollowUp.layer, LookAhead.layer, ...conditionLayers, ...draftLayers]));
