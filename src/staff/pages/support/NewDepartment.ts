/** A department that is added. What it asks and who answers there is said once it is there. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { DepartmentId } from "#domain/Ids";
import { noTargets } from "#domain/ReplyTimes";
import { DepartmentInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetSettings } from "../setup/Parts.ts";
import { departmentFields } from "./DepartmentForm.ts";
import { GetReplyTimes } from "./Desk.ts";

class AddDepartment extends UiHttpApi.CommandService<AddDepartment>()("staff/AddDepartment", {
  ...commands,
  group: "desk",
  endpoint: "addDepartment",
}) {}

const AddForm = Form.make("AddForm", {
  input: DepartmentInput,
  command: AddDepartment,
  args: (payload) => ({ payload }),
});

const blank: typeof DepartmentInput.Encoded = {
  name: {},
  description: {},
  email: null,
  aliases: [],
  customersOnly: false,
  opensByMail: true,
  hidden: false,
  confirms: true,
  closedBy: "requester",
  asksOpinion: false,
  targets: noTargets,
  closesAfter: null,
};

const Message = UiSchema.TaggedEnum({ Added: { id: DepartmentId } });
const { Department: address } = Router.navigable(StaffRoute);

export const NewDepartment = Html.component({
  name: "NewDepartment",
  props: Schema.Struct({ route: StaffRoute.subset(["NewDepartment"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    times: { query: GetReplyTimes, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { settings, times } = h.queries;
      return LoadedPage(h, h.reads.words, AsyncResult.all({ settings, times }), (known) =>
        Page(h, {
          props: { title: h.reads.texts.titles.NewDepartment },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: page.title(h.h1) }),
              AddForm(h, {
                props: { subject: null, initial: blank },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) =>
                  departmentFields(h, h.reads, form, {
                    isNew: true,
                    asked: null,
                    usual: { targets: known.times.targets, closesAfter: known.settings.closeTicketsAfter },
                  }),
              }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([GetReplyTimes.layer, GetSettings.layer, AddDepartment.layer]));
