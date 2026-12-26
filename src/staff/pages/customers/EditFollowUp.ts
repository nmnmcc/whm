/** The form for a mail that goes out by itself. Beside it stands who gets it next as the form says it now. */
import { Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { Language } from "#domain/Language";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { draftLayers } from "../setup/Drafts.ts";
import { conditionLayers, GetChoices } from "./Conditions.ts";
import { ChangeFollowUp, EditForm, filled, FollowUpInputs, GetFollowUp } from "./FollowUpForm.ts";
import { LookAhead } from "./FollowUpOutlook.ts";
import { Opened } from "./Writing.ts";

const { FollowUp: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {}, Chosen: { language: Language } });

export const EditFollowUp = Html.component({
  name: "EditFollowUp",
  props: Schema.Struct({ route: StaffRoute.subset(["EditFollowUp"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    followUp: { query: GetFollowUp, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Chosen: (_, { language }) => language,
    },
    view: (h, opened) => {
      const { texts, words } = h.reads;
      const writes = { opened, onSelect: (language: Language) => Message.Chosen({ language }) };
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ followUp: h.queries.followUp, choices: h.queries.choices }),
        ({ choices, followUp: { id, name, ...values } }) =>
          Page(h, {
            props: { title: texts.titles.EditFollowUp },
            view: (page) =>
              h.section.class("stack").children(
                Head(h, { title: page.title(h.h1), about: name }),
                EditForm(h, {
                  props: {
                    subject: id,
                    initial: filled({ name, ...Struct.omit(values, ["since", "progress", "answered"]) }),
                  },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => FollowUpInputs(h, words, texts, form, choices, writes, id),
                }),
              ),
          }),
      );
    },
  })
  .pipe(
    Component.provide([GetFollowUp.layer, ChangeFollowUp.layer, LookAhead.layer, ...conditionLayers, ...draftLayers]),
  );
