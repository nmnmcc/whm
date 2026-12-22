import { Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { fieldsOf, ModuleSettings, RegistrarInput, RegistrarName, registrars } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { catalogued } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AccountInputs, Accounts, valuesOf, withoutSecrets } from "./ModuleForm.ts";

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

const fields = {
  namecheap: fieldsOf(registrars.namecheap.settings),
  namesilo: fieldsOf(registrars.namesilo.settings),
  resellerclub: fieldsOf(registrars.resellerclub.settings),
};

const labelOf = ({ name }: { readonly name: RegistrarName }) => registrars[name].label;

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
      const inputsOf = (name: RegistrarName) => catalogued(texts, name, fields[name]);
      return Page(h, {
        props: { title: texts.titles.Registrars },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.setup.hub.about.Registrars }),
            Loaded(h, words, h.queries.registrars, (accounts) =>
              h.div.class("stack").children(
                h.p(own.useHint, " ", h.a.attr("href", StaffRoute.Extensions.href()).children(texts.titles.Extensions)),
                Accounts(h, texts, accounts, {
                  label: labelOf,
                  about: ({ name }) => own.about[name],
                  icon: "language",
                  edit: h.props.route.search.edit,
                  href: (edit) => StaffRoute.Registrars.href({ search: { edit } }),
                  form: (account) =>
                    RegistrarForm(h, {
                      props: { subject: null, initial: valuesOf(account, inputsOf(account.name)) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) =>
                        AccountInputs(h, words, texts, form, {
                          account,
                          inputs: inputsOf(account.name),
                          enabled: { label: own.use },
                          href: StaffRoute.Registrars.href(),
                        }),
                    }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListRegistrars.layer, SaveRegistrar.layer]));
