import { Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { accessPoints, AccessPointInput, AccessPointName, fieldsOf, ModuleSettings } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { catalogued } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AccountInputs, Accounts, valuesOf, withoutSecrets } from "./ModuleForm.ts";

class ListAccessPoints extends UiHttpApi.QueryService<ListAccessPoints>()("staff/ListAccessPoints", {
  ...queries,
  group: "setup",
  endpoint: "accessPoints",
}) {}
class SaveAccessPoint extends UiHttpApi.CommandService<SaveAccessPoint>()("staff/SaveAccessPoint", {
  ...commands,
  group: "setup",
  endpoint: "saveAccessPoint",
}) {}

/** The form can hold the settings of any access point. What is wrong with them is said by the one that it is for. */
const AccessPointForm = Form.make("AccessPointForm", {
  input: Schema.Struct({ name: AccessPointName, enabled: Schema.Boolean, settings: ModuleSettings }).pipe(
    Schema.decodeTo(Schema.toType(AccessPointInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: SaveAccessPoint,
  args: (payload) => ({ payload }),
  forget: withoutSecrets,
});

const fields = {
  einvoicebe: fieldsOf(accessPoints.einvoicebe.settings),
};

const labelOf = ({ name }: { readonly name: AccessPointName }) => accessPoints[name].label;

const { AccessPoints: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const AccessPoints = Html.component({
  name: "AccessPoints",
  props: Schema.Struct({ route: StaffRoute.subset(["AccessPoints"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { accessPoints: { query: ListAccessPoints, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.accessPoints;
      const inputsOf = (name: AccessPointName) => catalogued(texts, name, fields[name]);
      return Page(h, {
        props: { title: texts.titles.AccessPoints },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.setup.hub.about.AccessPoints }),
            Loaded(h, words, h.queries.accessPoints, (accounts) =>
              h.div.class("stack").children(
                h.p.class("narrow").children(own.intro),
                Accounts(h, texts, accounts, {
                  label: labelOf,
                  about: ({ name }) => own.about[name],
                  icon: "send",
                  edit: h.props.route.search.edit,
                  href: (edit) => StaffRoute.AccessPoints.href({ search: { edit } }),
                  form: (account) =>
                    AccessPointForm(h, {
                      props: { subject: null, initial: valuesOf(account, inputsOf(account.name)) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) =>
                        AccountInputs(h, words, texts, form, {
                          account,
                          inputs: inputsOf(account.name),
                          enabled: { label: own.use, hint: own.useHint },
                          href: StaffRoute.AccessPoints.href(),
                        }),
                    }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAccessPoints.layer, SaveAccessPoint.layer]));
