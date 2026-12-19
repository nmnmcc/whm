import { Array, Option, pipe, Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { fieldsOf, RegistrarInput, RegistrarName, registrars } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { type Inputs, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AccountInputs, AccountTable, valuesOf, withoutSecrets } from "./ModuleForm.ts";

class ListRegistrars extends UiHttpApi.QueryService<ListRegistrars>()("staff/ListRegistrars", {
  ...queries,
  group: "setup",
  endpoint: "registrars",
}) {}
class SaveRegistrar extends UiHttpApi.CommandService<SaveRegistrar>()("staff/SaveRegistrar", {
  ...commands,
  group: "setup",
  endpoint: "saveRegistrar",
}) {}

/** The form can hold the settings of any registrar. What is wrong with them is said by the one that it is for. */
const RegistrarForm = Form.make("RegistrarForm", {
  input: Schema.Struct({ name: RegistrarName, enabled: Schema.Boolean, settings: ModuleSettings }).pipe(
    Schema.decodeTo(Schema.toType(RegistrarInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: SaveRegistrar,
  args: (payload) => ({ payload }),
  forget: withoutSecrets,
});

const inputs: Readonly<Record<RegistrarName, Inputs>> = {
  namecheap: fieldsOf(registrars.namecheap.settings),
  namesilo: fieldsOf(registrars.namesilo.settings),
  resellerclub: fieldsOf(registrars.resellerclub.settings),
};

const labelOf = (name: RegistrarName) => registrars[name].label;

const { Registrars: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Registrars = Html.component({
  name: "Registrars",
  props: Schema.Struct({ route: StaffRoute.subset(["Registrars"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { registrars: { query: ListRegistrars, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.modules;
      return Page(h, {
        props: { title: texts.titles.Registrars },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.registrars, (accounts) =>
              h.div.class("stack").children(
                pipe(
                  accounts,
                  Array.findFirst(({ name }) => name === h.props.route.search.edit),
                  Option.match({
                    onNone: () => null,
                    onSome: (account) =>
                      h.section
                        .key(account.name)
                        .class("card stack")
                        .children(
                          h.h2(labelOf(account.name)),
                          RegistrarForm(h, {
                            props: { subject: null, initial: valuesOf(account, inputs[account.name]) },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) =>
                              AccountInputs(h, words, texts, form, {
                                account,
                                inputs: inputs[account.name],
                                enabled: { label: own.use, hint: own.useHint },
                                href: StaffRoute.Registrars.href(),
                              }),
                          }),
                        ),
                  }),
                ),
                AccountTable(h, words, texts, accounts, {
                  label: labelOf,
                  href: (edit) => StaffRoute.Registrars.href({ search: { edit } }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListRegistrars.layer, SaveRegistrar.layer]));
