/** What belongs to whoever is signed in, whichever account they are in: their name, how they sign in, and where. */
import { Array, Effect, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { changing } from "#components/Everything";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Beside, Part } from "#components/Record";
import * as Revealed from "#components/Revealed";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { AllowedApplication } from "#domain/Applications";
import { EmailChange, SignInPart, type SignInView } from "#domain/Credentials";
import type { IdentityView } from "#domain/Identities";
import { ApplicationId } from "#domain/Ids";
import { hereAmong } from "#domain/Sessions";
import { Slug } from "#domain/Text";
import { UserProfile } from "#domain/Users";
import { adding, addition } from "#entrance/Passkeys";
import * as Entrance from "#entrance/Security";
import { make as makeSheets } from "#entrance/Sheets";

import { commands, CustomerClient, queries } from "../../Client.ts";
import { CustomerRoute, type SecurityPart } from "../../routes.ts";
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
const ConnectButton = Action.make("ConnectButton", Slug, {
  command: Connect,
  args: (slug) => ({ params: { slug } }),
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
}) {}
class GetSignIn extends UiHttpApi.QueryService<GetSignIn>()("customer/GetSignIn", {
  ...queries,
  group,
  endpoint: "signIn",
}) {}
class ListOwnSessions extends UiHttpApi.QueryService<ListOwnSessions>()("customer/ListOwnSessions", {
  ...queries,
  group,
  endpoint: "sessions",
}) {}
class GetSignInLog extends UiHttpApi.QueryService<GetSignInLog>()("customer/GetSignInLog", {
  ...queries,
  group,
  endpoint: "signInLog",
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
  ...changing,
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
class ProposeCodes extends UiHttpApi.CommandService<ProposeCodes>()("customer/ProposeCodes", {
  ...commands,
  group,
  endpoint: "proposeCodes",
}) {}
class RenewCodes extends UiHttpApi.CommandService<RenewCodes>()("customer/RenewCodes", {
  ...commands,
  group,
  endpoint: "renewCodes",
}) {}
class RemovePassword extends UiHttpApi.CommandService<RemovePassword>()("customer/RemovePassword", {
  ...commands,
  group,
  endpoint: "removePassword",
}) {}
class AllowMailCodes extends UiHttpApi.CommandService<AllowMailCodes>()("customer/AllowMailCodes", {
  ...commands,
  group,
  endpoint: "allowMailCodes",
}) {}
class EndSession extends UiHttpApi.CommandService<EndSession>()("customer/EndSession", {
  ...commands,
  group,
  endpoint: "endSession",
}) {}
class EndOtherSessions extends UiHttpApi.CommandService<EndOtherSessions>()("customer/EndOtherSessions", {
  ...commands,
  group,
  endpoint: "endOtherSessions",
}) {}
class ChooseNotice extends UiHttpApi.CommandService<ChooseNotice>()("customer/ChooseNotice", {
  ...commands,
  group,
  endpoint: "chooseSignInNotice",
}) {}

const Sheets = makeSheets({
  changePassword: ChangePassword,
  proposeTotp: ProposeTotp,
  enableTotp: EnableTotp,
  addPasskey: AddPasskey,
  proposeCodes: ProposeCodes,
  renewCodes: RenewCodes,
});
const Own = Entrance.make({
  removePassword: RemovePassword,
  disableTotp: DisableTotp,
  removePasskey: RemovePasskey,
  endSession: EndSession,
  endOtherSessions: EndOtherSessions,
  chooseNotice: ChooseNotice,
});
/** What it stands for is what shall be. */
const MailCodesSwitch = Action.make("MailCodesSwitch", Schema.Boolean, {
  command: AllowMailCodes,
  args: (allowed) => ({ payload: { allowed } }),
});

const PersonForm = Form.make("PersonForm", {
  input: UserProfile,
  command: EditSelf,
  args: (payload) => ({ payload }),
});
const filled = Form.filled(UserProfile);

const RemovalButton = Action.make("RemovalButton", Schema.Null, { command: RemoveSelf, args: () => ({}) });

const Message = UiSchema.TaggedEnum({
  Finished: {},
  Opened: { part: SignInPart },
  Renewed: {},
  Removed: {},
  Away: { url: Schema.String },
});

const { Security: address } = Router.navigable(CustomerRoute);
const back = CustomerRoute.Security.href();
const linkTo = (edit: SecurityPart) => CustomerRoute.Security.href({ search: { edit } });

const isSignInPart = Schema.is(SignInPart);

const EmailForm = Form.make("EmailForm", {
  input: EmailChange,
  command: ChangeEmail,
  args: (payload) => ({ payload }),
  names: Struct.get("email"),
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
    sessions: { query: ListOwnSessions, args: () => ({}) },
    log: { query: GetSignInLog, args: () => ({}) },
    phonePin: { query: GetPhonePin, args: ({ reads: { visit } }) => (visit.site.phonePin ? {} : undefined) },
    identities: { query: ListIdentities, args: () => ({}) },
    allowed: { query: ListAllowed, args: () => ({}) },
  },
})
  .make({
    init: () => ({ pins: 0 }),
    update: {
      Finished: ($) => $.run(address.push().pipe(Command.asNoop)),
      Opened: ($, { part }) => $.run(address.push({ search: { edit: part } }).pipe(Command.asNoop)),
      Renewed: ({ model }) => ({ pins: model.pins + 1 }),
      Removed: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
      Away: ($, { url }) => $.run(Leave.make({ to: url }).pipe(Command.asNoop)),
    },
    view: (h, { pins }) => {
      const { texts, visit, words } = h.reads;
      const { applications: programs, email, identities, person: own, phonePin, profile } = texts.account;
      const { format, messages } = words;
      const { edit } = h.props.route.search;
      const { mail, password, ways } = messages.entrance.security;

      const person = (self: UserProfile) =>
        Part(
          h,
          { title: own.title },
          PersonForm(h, {
            props: { subject: null, initial: filled(self) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("name"), { label: own.name, autocomplete: "name" }),
                fields.select(fields.cell("language"), {
                  label: profile.language,
                  hint: own.languageHint,
                  options: languages,
                }),
                fields.submit(messages.common.save),
              );
            },
          }),
        );

      const pinOf = ({ isMade }: { readonly isMade: boolean }) => {
        const renewal = RenewPinButton(h, {
          props: { subject: null, label: isMade ? phonePin.renew : phonePin.make, look: isMade ? "text" : "side" },
          onEmit: { Done: () => Message.Renewed() },
        });
        return Part(
          h,
          { title: phonePin.title, more: isMade && renewal },
          h.p.class("small faint").children(phonePin.intro),
          isMade ? PhonePin(h, { key: `${pins}`, props: { id: null, label: phonePin.show, look: "side" } }) : renewal,
        );
      };

      const removal = () =>
        Part(
          h,
          { title: own.removeTitle },
          h.p.class("small faint").children(own.removeHint),
          RemovalButton(h, {
            props: {
              subject: null,
              label: own.remove,
              look: "bad",
              doubt: { question: own.removeTitle, consequence: own.removeConsequence },
            },
            onEmit: { Done: () => Message.Removed() },
          }),
        );

      const changeEmail = (now: string) =>
        h.div.class("stack").children(
          h.p(now),
          EmailForm(h, {
            props: { success: email.done, subject: null, initial: { email: "" } },
            onEmit: { Sent: () => Message.Finished() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("email"), {
                  label: email.next,
                  hint: email.hint,
                  type: "email",
                  autocomplete: "email",
                }),
                fields.finish(email.save, back),
              );
            },
          }),
        );

      const byMail = ({ email: to, lastUses, mailCodes, onlyWay }: SignInView) => ({
        key: "mail",
        name: mail.title,
        details: visit.person?.isVerified === false ? format.list([to, email.isUnconfirmed]) : to,
        lastUsedAt: lastUses.mail,
        toggle: MailCodesSwitch(h, {
          props: {
            subject: mailCodes !== true,
            label: mail.title,
            isOn: mailCodes === true,
            isOff: onlyWay === "mail",
            ...(mailCodes === true ? { doubt: { question: mail.question, consequence: mail.consequence } } : {}),
          },
        }),
        change: Entrance.ChangeLink(h, password.change, email.title, linkTo("email")),
      });

      const connectedTo = (onlyWay: SignInView["onlyWay"], { email: theirs, lastUsedAt, name, slug }: IdentityView) => {
        const props = {
          subject: slug,
          doubt: { question: identities.question(name), consequence: identities.consequence },
        };
        return {
          key: slug,
          name,
          details: theirs ?? "",
          lastUsedAt,
          toggle: DisconnectButton(h, {
            key: `${slug} switch`,
            props: { ...props, label: name, isOn: true, isOff: onlyWay === "service" },
          }),
          change: DisconnectButton(h, {
            key: slug,
            props: { ...props, label: identities.disconnect, look: "text", isOff: onlyWay === "service" },
          }),
        };
      };

      const connectable = ({ name, slug }: { readonly name: string; readonly slug: Slug }) => {
        const onEmit = { Done: ({ result }: { readonly result: { readonly url: string } }) => Message.Away(result) };
        return {
          key: slug,
          name,
          details: "",
          lastUsedAt: null,
          toggle: ConnectButton(h, {
            key: `${slug} switch`,
            props: { subject: slug, label: name, isOn: false },
            onEmit,
          }),
          change: ConnectButton(h, {
            key: slug,
            props: { subject: slug, object: name, label: identities.connect, look: "text" },
            onEmit,
          }),
        };
      };

      const programsOf = (allowed: Array.NonEmptyReadonlyArray<AllowedApplication>) =>
        Part(
          h,
          { title: programs.title },
          Table(h, words, {
            rows: allowed,
            key: ({ id }) => id,
            columns: [
              {
                name: programs.title,
                cell: ({ address: site, name }) =>
                  h.a.attrs({ href: site.href, rel: "external noreferrer" }).children(name),
              },
              {
                name: ways.details,
                cell: ({ scopes }) => format.list(Array.map(scopes, (scope) => messages.vocabulary.scope[scope])),
              },
              { name: programs.allowed, cell: ({ allowedAt }) => Day(h, words, format.dayOf(allowedAt)) },
              {
                name: null,
                isShort: true,
                cell: ({ id, name }) =>
                  WithdrawButton(h, {
                    key: id,
                    props: {
                      subject: id,
                      label: programs.withdraw,
                      look: "text",
                      doubt: { question: programs.question(name), consequence: programs.consequence },
                    },
                  }),
              },
            ],
          }),
        );

      const all = AsyncResult.all({
        self: h.queries.self,
        signIn: h.queries.signIn,
        sessions: h.queries.sessions,
        log: h.queries.log,
        identities: h.queries.identities,
        allowed: h.queries.allowed,
        phonePin: visit.site.phonePin ? h.queries.phonePin : AsyncResult.success(null),
      });

      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("stack stack-l").children(
            page.title(h.h1),
            Loaded(h, words, all, ({ allowed, identities: known, log, phonePin: pin, self, sessions, signIn }) => {
              const open = Array.filter(
                visit.site.signInWith,
                ({ slug }) => !Array.some(known, (identity) => identity.slug === slug),
              );
              return h.div.class("stack stack-l").children(
                Entrance.Demand(
                  h,
                  words,
                  signIn,
                  visit.person?.needsSecondStep === true ? CustomerRoute.Accounts.href() : null,
                ),
                Sheets(h, {
                  props: {
                    signIn,
                    open: isSignInPart(edit) ? edit : null,
                    back,
                    device: hereAmong(sessions),
                    company: visit.site.companyName,
                  },
                  onEmit: { Finished: () => Message.Finished() },
                }),
                Beside(
                  h,
                  [
                    person(self),
                    pin !== null && pinOf(pin),
                    Own.Notices(h, words, signIn),
                    Entrance.SignInLog(h, words, log),
                    // The rules would refuse everyone else.
                    visit.person?.accounts === 0 && removal(),
                  ],
                  Own.Passkeys(h, words, signIn, linkTo("passkey")),
                  Entrance.Ways(h, words, [
                    ...Own.ways(h, words, signIn, linkTo, (part) => Message.Opened({ part })),
                    byMail(signIn),
                    ...Array.map(known, (identity) => connectedTo(signIn.onlyWay, identity)),
                    ...Array.map(open, connectable),
                  ]),
                  Own.Devices(h, words, sessions),
                  // Who has allowed none has nothing to see here, and learns of them where a program asks.
                  Array.isReadonlyArrayNonEmpty(allowed) && programsOf(allowed),
                ),
                Front(h, {
                  props: { title: edit === "email" ? email.title : null, name: "edit" },
                  slots: { form: edit === "email" ? changeEmail(signIn.email) : null },
                }),
              );
            }),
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
      ListOwnSessions.layer,
      GetSignInLog.layer,
      ChangeEmail.layer,
      ChangePassword.layer,
      RemovePassword.layer,
      AllowMailCodes.layer,
      ProposeTotp.layer,
      EnableTotp.layer,
      DisableTotp.layer,
      AddPasskey.layer,
      RemovePasskey.layer,
      ProposeCodes.layer,
      RenewCodes.layer,
      EndSession.layer,
      EndOtherSessions.layer,
      ChooseNotice.layer,
    ]),
  );
