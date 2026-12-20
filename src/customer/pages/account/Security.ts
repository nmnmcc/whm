/** What belongs to whoever is signed in, whichever account they are in: their name, and how they sign in. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Words } from "#components/Words";
import { Confirmation, EmailChange } from "#domain/Credentials";
import { UserProfile } from "#domain/Users";
import * as Entrance from "#entrance/Security";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "self";

class GetSelf extends UiHttpApi.QueryService<GetSelf>()("customer/GetSelf", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class EditSelf extends UiHttpApi.CommandService<EditSelf>()("customer/EditSelf", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class RemoveSelf extends UiHttpApi.CommandService<RemoveSelf>()("customer/RemoveSelf", {
  ...commands,
  group,
  endpoint: "remove",
  // Nobody is signed in any more who could ask for anything.
  invalidates: () => [],
}) {}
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

const PersonForm = Form.make("PersonForm", {
  input: UserProfile,
  command: EditSelf,
  args: (payload) => ({ payload }),
});
const filled = Form.filled(UserProfile);

const RemovalForm = Form.make("RemovalForm", {
  input: Confirmation,
  command: RemoveSelf,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Removed: {} });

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
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { self: { query: GetSelf, args: () => ({}) }, signIn: { query: GetSignIn, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { email: emailTexts, person: own, profile } = texts.account;
      // The rules would refuse everyone else.
      const isAlone = visit.person?.accounts === 0;
      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("narrow stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.self, (self) =>
              h.section.class("stack").children(
                h.h2(own.title),
                PersonForm(h, {
                  props: { subject: null, initial: filled(self) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint, autocomplete: "name" }),
                      fields.select(fields.cell("language"), {
                        label: profile.language,
                        hint: own.languageHint,
                        options: languages,
                      }),
                      fields.submit(words.messages.common.save),
                    );
                  },
                }),
              ),
            ),
            Loaded(h, words, h.queries.signIn, ({ email, hasTotp }) =>
              h.div.class("stack-l stack").children(
                h.section.class("stack").children(
                  h.h2(emailTexts.title),
                  h.p(email),
                  EmailForm(h, {
                    props: { subject: null, initial: { email: "", password: Redacted.make("") } },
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
                        fields.submit(emailTexts.save, emailTexts.done),
                      );
                    },
                  }),
                ),
                Protection(h, { props: { hasTotp } }),
              ),
            ),
            isAlone &&
              h.section.class("stack").children(
                h.h2(own.removeTitle),
                h.p(own.removeHint),
                RemovalForm(h, {
                  props: { subject: null, initial: { password: Redacted.make("") } },
                  onEmit: { Sent: () => Message.Removed() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.password(fields.cell("password"), {
                        label: emailTexts.password,
                        autocomplete: "current-password",
                      }),
                      fields.submit(own.remove),
                    );
                  },
                }),
              ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSelf.layer,
      EditSelf.layer,
      RemoveSelf.layer,
      GetSignIn.layer,
      ChangeEmail.layer,
      ChangePassword.layer,
      ProposeTotp.layer,
      EnableTotp.layer,
      DisableTotp.layer,
    ]),
  );
