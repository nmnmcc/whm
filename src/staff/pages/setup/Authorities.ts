import { Array, Option, pipe, Schema, SchemaTransformation } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { authorities, AuthorityInput, AuthorityName, fieldsOf } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { type Inputs, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AccountInputs, AccountTable, valuesOf, withoutSecrets } from "./ModuleForm.ts";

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
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Loaded(h, words, h.queries.authorities, (accounts) =>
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
                          h.p(own.about[account.name]),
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
                        ),
                  }),
                ),
                AccountTable(h, words, texts, accounts, {
                  label: labelOf,
                  href: (edit) => StaffRoute.Authorities.href({ search: { edit } }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAuthorities.layer, SaveAuthority.layer]));
