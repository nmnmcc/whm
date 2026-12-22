/** What belongs to whoever is signed in, whichever account they are in: their name, and how they sign in. */
import { Array, Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Everything } from "#components/Everything";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import * as Revealed from "#components/Revealed";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { EmailChange } from "#domain/Credentials";
import { ApplicationId } from "#domain/Ids";
import { Slug } from "#domain/Text";
import { UserProfile } from "#domain/Users";
import { adding, addition } from "#entrance/Passkeys";
import * as Entrance from "#entrance/Security";

import { commands, CustomerClient, queries } from "../../Client.ts";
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
class GetPhonePin extends UiHttpApi.QueryService<GetPhonePin>()("customer/GetPhonePin", {
  ...queries,
  group,
  endpoint: "phonePin",
}) {}
class ShowPhonePin extends UiHttpApi.CommandService<ShowPhonePin>()("customer/ShowPhonePin", {
  ...commands,
  invalidates: () => [],
  group,
  endpoint: "showPhonePin",
}) {}
const PhonePin = Revealed.make("PhonePin", Schema.Null, {
  command: ShowPhonePin,
  args: () => ({}),
  secretOf: ({ pin }) => pin,
});
class RenewPhonePin extends UiHttpApi.CommandService<RenewPhonePin>()("customer/RenewPhonePin", {
  ...commands,
  group,
  endpoint: "renewPhonePin",
}) {}
const RenewPinButton = Action.make("RenewPinButton", Schema.Null, { command: RenewPhonePin, args: () => ({}) });

class ListIdentities extends UiHttpApi.QueryService<ListIdentities>()("customer/ListIdentities", {
  ...queries,
  group: "identities",
  endpoint: "list",
}) {}
class Connect extends UiHttpApi.CommandService<Connect>()("customer/Connect", {
  ...commands,
  group: "identities",
  endpoint: "connect",
  // The browser goes to the service.
  invalidates: () => [],
}) {}
class Disconnect extends UiHttpApi.CommandService<Disconnect>()("customer/Disconnect", {
  ...commands,
  group: "identities",
  endpoint: "disconnect",
}) {}
const ConnectForm = Form.make("ConnectForm", {
  input: Schema.Struct({ slug: Slug }),
  command: Connect,
  args: (params) => ({ params }),
  isOnceOnly: true,
});
const DisconnectButton = Action.make("DisconnectButton", Slug, {
  command: Disconnect,
  args: (slug) => ({ params: { slug } }),
});

class ListAllowed extends UiHttpApi.QueryService<ListAllowed>()("customer/ListAllowed", {
  ...queries,
  group: "consents",
  endpoint: "list",
}) {}
class Withdraw extends UiHttpApi.CommandService<Withdraw>()("customer/Withdraw", {
  ...commands,
  group: "consents",
  endpoint: "withdraw",
}) {}

const WithdrawButton = Action.make("WithdrawButton", ApplicationId, {
  command: Withdraw,
  args: (id) => ({ params: { id } }),
});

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
class AddPasskey extends Command.Service<AddPasskey>()("customer/AddPasskey", {
  ...addition,
  invalidates: () => [Everything],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Effect.service(CustomerClient),
      (client) => (args) => HttpApiClientError.wrap(adding(client[group])(args)),
    ),
  );
}
class RemovePasskey extends UiHttpApi.CommandService<RemovePasskey>()("customer/RemovePasskey", {
  ...commands,
  group,
  endpoint: "removePasskey",
}) {}
class RenewCodes extends UiHttpApi.CommandService<RenewCodes>()("customer/RenewCodes", {
  ...commands,
  group,
  endpoint: "renewCodes",
}) {}

const Protection = Entrance.make({
  changePassword: ChangePassword,
  proposeTotp: ProposeTotp,
  enableTotp: EnableTotp,
  disableTotp: DisableTotp,
  addPasskey: AddPasskey,
  removePasskey: RemovePasskey,
  renewCodes: RenewCodes,
});

const PersonForm = Form.make("PersonForm", {
  input: UserProfile,
  command: EditSelf,
  args: (payload) => ({ payload }),
});
const filled = Form.filled(UserProfile);

const RemovalButton = Action.make("RemovalButton", Schema.Null, { command: RemoveSelf, args: () => ({}) });

const Message = UiSchema.TaggedEnum({ Renewed: {}, Removed: {}, Away: { url: Schema.String } });

const EmailForm = Form.make("EmailForm", {
  input: EmailChange,
  command: ChangeEmail,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

export const Security = Html.component({
  name: "SecurityPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["Security"]) }),
  /** How often another PIN was made, as the one that is shown is wrong then. */
  model: Schema.Struct({ pins: Schema.Int }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    self: { query: GetSelf, args: () => ({}) },
    signIn: { query: GetSignIn, args: () => ({}) },
    phonePin: { query: GetPhonePin, args: ({ reads: { visit } }) => (visit.site.phonePin ? {} : undefined) },
    identities: { query: ListIdentities, args: () => ({}) },
    allowed: { query: ListAllowed, args: () => ({}) },
  },
})
  .make({
    init: () => ({ pins: 0 }),
    update: {
      Renewed: ({ model }) => ({ pins: model.pins + 1 }),
      Removed: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
      Away: ($, { url }) => $.run(Leave.make({ to: url }).pipe(Command.asNoop)),
    },
    view: (h, { pins }) => {
      const { texts, visit, words } = h.reads;
      const { email: emailTexts, person: own, profile } = texts.account;
      // The rules would refuse everyone else.
      const isAlone = visit.person?.accounts === 0;

      const phonePin = h.section.class("stack").children(
        h.h2(texts.account.phonePin.title),
        h.p(texts.account.phonePin.intro),
        Loaded(h, words, h.queries.phonePin, ({ isMade }) =>
          h.div.class("stack").children(
            isMade && PhonePin(h, { key: `${pins}`, props: { id: null, label: texts.account.phonePin.show } }),
            RenewPinButton(h, {
              props: { subject: null, label: isMade ? texts.account.phonePin.renew : texts.account.phonePin.make },
              onEmit: { Done: () => Message.Renewed() },
            }),
          ),
        ),
      );

      const others = texts.account.identities;
      const elsewhere = Loaded(h, words, h.queries.identities, (connected) => {
        const open = Array.filter(
          visit.site.signInWith,
          ({ slug }) => !Array.some(connected, (identity) => identity.slug === slug),
        );
        return h.section.class("stack").children(
          h.h2(others.title),
          h.p(others.intro),
          Table(h, words, {
            rows: connected,
            key: ({ slug }) => slug,
            empty: others.none,
            columns: [
              { name: others.service, cell: ({ name }) => name },
              { name: others.account, cell: ({ email }) => email ?? "" },
              {
                name: others.lastUsed,
                cell: ({ lastUsedAt }) => (lastUsedAt === null ? others.never : Moment(h, words, lastUsedAt)),
              },
              {
                name: null,
                cell: ({ name, slug }) =>
                  DisconnectButton(h, {
                    key: slug,
                    props: {
                      subject: slug,
                      label: others.disconnect,
                      look: "plain",
                      doubt: { question: others.question(name), consequence: others.consequence },
                    },
                  }),
              },
            ],
          }),
          Array.match(open, {
            onEmpty: () => null,
            onNonEmpty: ([first]) =>
              ConnectForm(h, {
                props: { subject: null, initial: { slug: first.slug } },
                onEmit: { Sent: ({ result }) => Message.Away(result) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.select(fields.cell("slug"), {
                      label: others.service,
                      hint: others.connectHint,
                      options: Array.map(open, ({ name, slug }) => ({ value: slug, label: name })),
                    }),
                    fields.submit(others.connect),
                  );
                },
              }),
          }),
        );
      });

      const programs = texts.account.applications;
      const { vocabulary } = words.messages;
      // Who has allowed none has nothing to see here, and learns of them where a program asks.
      const applications = Loaded(h, words, h.queries.allowed, (allowed) =>
        Array.isReadonlyArrayNonEmpty(allowed)
          ? h.section.class("stack").children(
              h.h2(programs.title),
              h.p(programs.intro),
              Table(h, words, {
                rows: allowed,
                key: ({ id }) => id,
                empty: "",
                columns: [
                  {
                    name: programs.application,
                    cell: ({ address, name }) =>
                      h.a.attrs({ href: address.href, rel: "external noreferrer" }).children(name),
                  },
                  {
                    name: programs.learns,
                    cell: ({ scopes }) => words.format.list(Array.map(scopes, (scope) => vocabulary.scope[scope])),
                  },
                  { name: programs.allowed, cell: ({ allowedAt }) => Moment(h, words, allowedAt) },
                  {
                    name: programs.lastUsed,
                    cell: ({ lastUsedAt }) => (lastUsedAt === null ? programs.never : Moment(h, words, lastUsedAt)),
                  },
                  {
                    name: null,
                    cell: ({ id, name }) =>
                      WithdrawButton(h, {
                        key: id,
                        props: {
                          subject: id,
                          label: programs.withdraw,
                          look: "plain",
                          doubt: { question: programs.question(name), consequence: programs.consequence },
                        },
                      }),
                  },
                ],
              }),
            )
          : h.div(),
      );

      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("narrow stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.signIn, (signIn) =>
              h.div.class("stack-l stack").children(
                Entrance.Demand(h, words, signIn),
                Loaded(h, words, h.queries.self, (self) =>
                  h.section.class("stack").children(
                    h.h2(own.title),
                    PersonForm(h, {
                      props: { subject: null, initial: filled(self) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(
                          fields.text(fields.cell("name"), {
                            label: own.name,
                            hint: own.nameHint,
                            autocomplete: "name",
                          }),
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
                h.section.class("stack").children(
                  h.h2(emailTexts.title),
                  h.p(signIn.email),
                  EmailForm(h, {
                    props: {
                      success: emailTexts.done,
                      subject: null,
                      initial: { email: "" },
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
                        fields.submit(emailTexts.save),
                      );
                    },
                  }),
                ),
                Array.isReadonlyArrayNonEmpty(visit.site.signInWith) && elsewhere,
                applications,
                visit.site.phonePin && phonePin,
                Protection(h, {
                  props: {
                    signIn,
                    onward: visit.person?.needsSecondStep === true ? CustomerRoute.Accounts.href() : null,
                  },
                }),
              ),
            ),
            isAlone &&
              h.section.class("stack").children(
                h.h2(own.removeTitle),
                h.p(own.removeHint),
                RemovalButton(h, {
                  props: {
                    subject: null,
                    label: own.remove,
                    look: "bad",
                    doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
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
      GetPhonePin.layer,
      ListIdentities.layer,
      Connect.layer,
      Disconnect.layer,
      ListAllowed.layer,
      Withdraw.layer,
      ShowPhonePin.layer,
      RenewPhonePin.layer,
      RemoveSelf.layer,
      GetSignIn.layer,
      ChangeEmail.layer,
      ChangePassword.layer,
      ProposeTotp.layer,
      EnableTotp.layer,
      DisableTotp.layer,
      AddPasskey.layer,
      RemovePasskey.layer,
      RenewCodes.layer,
    ]),
  );
