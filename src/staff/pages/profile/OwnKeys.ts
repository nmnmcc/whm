/** The keys with which programs of an administrator use the API. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { openapiPath } from "#domain/api/StaffSide";
import { ApiKeyId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import { ApiKeyInput, ApiKeySecret } from "#domain/Staff";

import { commands, queries } from "../../Client.ts";
import { KeyTable } from "../../Keys.ts";
import { permissionFields } from "../../Permissions.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffSignIn";

class ListKeys extends UiHttpApi.QueryService<ListKeys>()("staff/ListOwnKeys", {
  ...queries,
  group,
  endpoint: "keys",
}) {}
class AddKey extends UiHttpApi.CommandService<AddKey>()("staff/AddKey", { ...commands, group, endpoint: "addKey" }) {}
class RemoveKey extends UiHttpApi.CommandService<RemoveKey>()("staff/RemoveOwnKey", {
  ...commands,
  group,
  endpoint: "removeKey",
}) {}

const AddForm = Form.make("AddForm", {
  input: ApiKeyInput,
  command: AddKey,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

const RemoveButton = Action.make("RemoveButton", ApiKeyId, {
  command: RemoveKey,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Added: { secret: ApiKeySecret }, Kept: {} });

export const OwnKeys = Html.component({
  name: "OwnKeys",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnKeys"]) }),
  /** The new key is a secret, which keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ fresh: Schema.NullOr(ApiKeySecret) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { keys: { query: ListKeys, args: () => ({}) } },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Added: (_, { secret }) => ({ fresh: secret }),
      Kept: () => ({ fresh: null }),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { keys: own } = texts.profile;

      const told = ({ key }: typeof ApiKeySecret.Type) =>
        h.section
          .class("notice notice-good stack")
          .children(
            h.h2(own.fresh),
            h.p(own.freshHint),
            h.p(h.code(Copyable(h, { props: { text: Redacted.value(key) } }))),
            h.p(own.header),
            h.p(h.code("Authorization: Bearer …")),
            h.button.class("button").attr("type", "button").on("click", Message.Kept()).children(own.kept),
          );

      return Page(h, {
        props: { title: texts.titles.OwnKeys },
        view: (page) =>
          h.section.class("stack-l stack").children(
            h.div
              .class("stack")
              .children(
                page.title(h.h1),
                h.p(own.intro),
                h.p(h.a.attrs({ href: addressIn(visit.site, openapiPath), rel: "external" }).children(own.manual)),
              ),
            h.div
              .class("outcome")
              .attr("role", "status")
              .children(fresh !== null && told(fresh)),
            Loaded(h, words, h.queries.keys, (keys) =>
              KeyTable(h, words, texts, keys, {
                hasOwners: false,
                hasLog: visit.sees("Activities"),
                remove: (id, props) => RemoveButton(h, { key: id, props: { subject: id, ...props } }),
              }),
            ),
            h.section.class("card stack").children(
              h.h2(own.add),
              AddForm(h, {
                props: { success: null, subject: null, initial: { description: "", permissions: [], networks: [] } },
                onEmit: { Sent: ({ result }) => Message.Added({ secret: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("description"), { label: own.description, hint: own.descriptionHint }),
                    permissionFields(h, fields, texts, fields.cell("permissions"), {
                      label: own.permissions,
                      may: visit.may,
                    }),
                    fields.lines(fields.cell("networks"), { label: own.networks, hint: own.networksHint }),
                    fields.submit(own.create),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListKeys.layer, AddKey.layer, RemoveKey.layer]));
