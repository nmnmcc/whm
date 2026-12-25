/** A role that is made. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { RoleId } from "#domain/Ids";
import { RoleInput } from "#domain/Staff";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { roleFields } from "./Role.ts";

const group = "admins";

class AddRole extends UiHttpApi.CommandService<AddRole>()("staff/AddRole", {
  ...commands,
  group,
  endpoint: "addRole",
}) {}
const AddForm = Form.make("AddForm", { input: RoleInput, command: AddRole, args: (payload) => ({ payload }) });
const { Role: address } = Router.navigable(StaffRoute);

const Addition = UiSchema.TaggedEnum({ Added: { id: RoleId } });

export const NewRole = Html.component({
  name: "NewRole",
  props: Schema.Struct({ route: StaffRoute.subset(["NewRole"]) }),
  model: Schema.Null,
  message: Addition,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) =>
      Page(h, {
        props: { title: h.reads.texts.titles.NewRole },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            AddForm(h, {
              props: { subject: null, initial: { name: "", permissions: [], leavesOut: [] } },
              onEmit: { Sent: ({ result }) => Addition.Added({ id: result }) },
              view: (form) => roleFields(h, h.reads, form, { isNew: true, may: h.reads.visit.may }),
            }),
          ),
      }),
  })
  .pipe(Component.provide(AddRole.layer));
