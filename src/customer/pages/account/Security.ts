/** How whoever is signed in does that. The owner of the account also has its address here. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { EmailChange } from "#domain/Credentials";
import * as Entrance from "#entrance/Security";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "customerSignIn";

class GetSignIn extends UiHttpApi.QueryService<GetSignIn>()("customer/GetSignIn", {
  ...queries,
  group,
  endpoint: "signIn",
}) {}
class ChangeEmail extends UiHttpApi.CommandService<ChangeEmail>()("customer/ChangeEmail", {
  ...commands,
  group,
  endpoint: "changeEmail",
}) {}
class ChangePassword extends UiHttpApi.CommandService<ChangePassword>()("customer/ChangePassword", {
  ...commands,
  group,
  endpoint: "changePassword",
}) {}
class ProposeTotp extends UiHttpApi.CommandService<ProposeTotp>()("customer/ProposeTotp", {
  ...commands,
  group,
  endpoint: "proposeTotp",
}) {}
class EnableTotp extends UiHttpApi.CommandService<EnableTotp>()("customer/EnableTotp", {
  ...commands,
  group,
  endpoint: "enableTotp",
}) {}
class DisableTotp extends UiHttpApi.CommandService<DisableTotp>()("customer/DisableTotp", {
  ...commands,
  group,
  endpoint: "disableTotp",
}) {}

const Protection = Entrance.make({
  changePassword: ChangePassword,
  proposeTotp: ProposeTotp,
  enableTotp: EnableTotp,
  disableTotp: DisableTotp,
});

const EmailForm = Form.make("EmailForm", {
  input: EmailChange,
  command: ChangeEmail,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

export const Security = Html.component({
  name: "SecurityPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["Security"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { signIn: { query: GetSignIn, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { email: emailTexts } = texts.account;
      const isOwner = visit.session?.as._tag === "Owner";
      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("narrow stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.signIn, ({ email, hasTotp }) =>
              h.div.class("stack-l stack").children(
                h.section.class("stack").children(
                  h.h2(emailTexts.title),
                  h.p(email),
                  isOwner &&
                    EmailForm(h, {
                      props: {
                        success: emailTexts.done,
                        subject: null,
                        initial: { email: "", password: Redacted.make("") },
                      },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(
                          fields.text(fields.cell("email"), {
                            label: emailTexts.next,
                            hint: emailTexts.hint,
                            type: "email",
                            autocomplete: "email",
                          }),
                          fields.password(fields.cell("password"), {
                            label: emailTexts.password,
                            autocomplete: "current-password",
                          }),
                          fields.submit(emailTexts.save),
                        );
                      },
                    }),
                ),
                Protection(h, { props: { hasTotp } }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSignIn.layer,
      ChangeEmail.layer,
      ChangePassword.layer,
      ProposeTotp.layer,
      EnableTotp.layer,
      DisableTotp.layer,
    ]),
  );
