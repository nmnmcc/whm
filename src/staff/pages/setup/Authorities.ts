import { Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { authorities, AuthorityInput, AuthorityName, fieldsOf } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { type Inputs, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AccountInputs, Accounts, valuesOf, withoutSecrets } from "./ModuleForm.ts";

class ListAuthorities extends UiHttpApi.QueryService<ListAuthorities>()("staff/ListAuthorities", {
  ...queries,
  group: "setup",
  endpoint: "authorities",
}) {}
class SaveAuthority extends UiHttpApi.CommandService<SaveAuthority>()("staff/SaveAuthority", {
  ...commands,
  group: "setup",
  endpoint: "saveAuthority",
}) {}

/** The form can hold the settings of any authority. What is wrong with them is said by the one that it is for. */
const AuthorityForm = Form.make("AuthorityForm", {
  input: Schema.Struct({ name: AuthorityName, enabled: Schema.Boolean, settings: ModuleSettings }).pipe(
    Schema.decodeTo(Schema.toType(AuthorityInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: SaveAuthority,
  args: (payload) => ({ payload }),
  forget: withoutSecrets,
});

const inputs: Readonly<Record<AuthorityName, Inputs>> = {
  hmrc: fieldsOf(authorities.hmrc.settings),
  vies: fieldsOf(authorities.vies.settings),
};

const labelOf = (name: AuthorityName) => authorities[name].label;

const { Authorities: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Authorities = Html.component({
  name: "Authorities",
  props: Schema.Struct({ route: StaffRoute.subset(["Authorities"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { authorities: { query: ListAuthorities, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.authorities;
      return Page(h, {
        props: { title: texts.titles.Authorities },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.setup.hub.about.Authorities }),
            Loaded(h, words, h.queries.authorities, (accounts) =>
              h.div.class("stack").children(
                h.p.class("narrow").children(own.intro),
                Accounts(h, texts, accounts, {
                  label: labelOf,
                  about: own.about,
                  icon: "account_balance",
                  edit: h.props.route.search.edit,
                  href: (edit) => StaffRoute.Authorities.href({ search: { edit } }),
                  form: (account) =>
                    AuthorityForm(h, {
                      props: { subject: null, initial: valuesOf(account, inputs[account.name]) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) =>
                        AccountInputs(h, words, texts, form, {
                          account,
                          inputs: inputs[account.name],
                          enabled: { label: own.use, hint: own.useHint },
                          href: StaffRoute.Authorities.href(),
                        }),
                    }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAuthorities.layer, SaveAuthority.layer]));
