/** What belongs to whoever is signed in, whichever account they are in: their name, and how they sign in. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, type DateTime, Effect, Predicate, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Everything } from "#components/Everything";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import * as Revealed from "#components/Revealed";
import { KeptOnes, Settings } from "#components/Settings";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import type { AllowedApplication } from "#domain/Applications";
import { EmailChange, SignInPart } from "#domain/Credentials";
import type { IdentityView } from "#domain/Identities";
import { ApplicationId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { Slug } from "#domain/Text";
import { UserProfile } from "#domain/Users";
import { adding, addition } from "#entrance/Passkeys";
import * as Entrance from "#entrance/Security";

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

const Message = UiSchema.TaggedEnum({ Saved: {}, Renewed: {}, Removed: {}, Away: { url: Schema.String } });

const { Security: address } = Router.navigable(CustomerRoute);
const back = CustomerRoute.Security.href();
const linkTo = (edit: SecurityPart) => CustomerRoute.Security.href({ search: { edit } });

/** What is known of something, in one line. */
const line = (...parts: ReadonlyArray<string | null>) => Array.join(Array.filter(parts, Predicate.isNotNull), " · ");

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
      Saved: ($) => $.run(address.push().pipe(Command.asNoop)),
      Renewed: ({ model }) => ({ pins: model.pins + 1 }),
      Removed: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
      Away: ($, { url }) => $.run(Leave.make({ to: url }).pipe(Command.asNoop)),
    },
    view: (h, { pins }) => {
      const { texts, visit, words } = h.reads;
      const { applications: programs, connected, email, identities, person: own, phonePin, profile } = texts.account;
      const { format, messages } = words;
      const { edit } = h.props.route.search;
      const hasServices = Array.isReadonlyArrayNonEmpty(visit.site.signInWith);
      const on = (at: DateTime.Utc | null) => (at === null ? null : format.day(format.dayOf(at)));

      const changePerson = (self: UserProfile) =>
        PersonForm(h, {
          props: { subject: null, initial: filled(self) },
          onEmit: { Sent: () => Message.Saved() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint, autocomplete: "name" }),
              fields.select(fields.cell("language"), {
                label: profile.language,
                hint: own.languageHint,
                options: languages,
              }),
              fields.finish(messages.common.save, back),
            );
          },
        });

      const changeEmail = (now: string) =>
        h.div.class("stack").children(
          h.p(now),
          EmailForm(h, {
            props: { success: email.done, subject: null, initial: { email: "" } },
            onEmit: { Sent: () => Message.Saved() },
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

      const changePin = (isMade: boolean) =>
        h.div.class("stack").children(
          h.p(phonePin.intro),
          isMade && PhonePin(h, { key: `${pins}`, props: { id: null, label: phonePin.show } }),
          RenewPinButton(h, {
            props: { subject: null, label: isMade ? phonePin.renew : phonePin.make },
            onEmit: { Done: () => Message.Renewed() },
          }),
          Finish(h, words, back, null),
        );

      const removal = h.div.class("stack").children(
        h.p(own.removeHint),
        Finish(
          h,
          words,
          back,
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
      );

      const changeIdentities = (known: ReadonlyArray<IdentityView>) => {
        const open = Array.filter(
          visit.site.signInWith,
          ({ slug }) => !Array.some(known, (identity) => identity.slug === slug),
        );
        return h.div.class("stack").children(
          h.p(identities.intro),
          KeptOnes(
            h,
            identities.title,
            Array.map(known, ({ email: theirs, lastUsedAt, name, slug }) => ({
              key: slug,
              name,
              icon: "link",
              state: line(theirs, identities.used(on(lastUsedAt))),
              action: DisconnectButton(h, {
                props: {
                  subject: slug,
                  label: identities.disconnect,
                  look: "plain",
                  doubt: { question: identities.question(name), consequence: identities.consequence },
                },
                onEmit: { Done: () => Message.Saved() },
              }),
            })),
          ),
          Array.match(open, {
            onEmpty: () => Finish(h, words, back, null),
            onNonEmpty: ([first]) =>
              ConnectForm(h, {
                props: { subject: null, initial: { slug: first.slug } },
                onEmit: { Sent: ({ result }) => Message.Away(result) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.select(fields.cell("slug"), {
                      label: identities.service,
                      hint: identities.connectHint,
                      options: Array.map(open, ({ name, slug }) => ({ value: slug, label: name })),
                    }),
                    fields.finish(identities.connect, back),
                  );
                },
              }),
          }),
        );
      };

      const changeApplications = (allowed: ReadonlyArray<AllowedApplication>) =>
        h.div.class("stack").children(
          h.p(programs.intro),
          KeptOnes(
            h,
            programs.title,
            Array.map(allowed, ({ address: site, allowedAt, id, lastUsedAt, name, scopes }) => ({
              key: id,
              name,
              icon: "apps",
              state: line(
                format.list(Array.map(scopes, (scope) => messages.vocabulary.scope[scope])),
                programs.used(format.day(format.dayOf(allowedAt)), on(lastUsedAt)),
              ),
              action: h.div.class("actions").children(
                LinkButton(h, { label: programs.open, href: site.href, color: "text" }).attr(
                  "rel",
                  "external noreferrer",
                ),
                WithdrawButton(h, {
                  props: {
                    subject: id,
                    label: programs.withdraw,
                    look: "plain",
                    doubt: { question: programs.question(name), consequence: programs.consequence },
                  },
                  onEmit: { Done: () => Message.Saved() },
                }),
              ),
            })),
          ),
          Finish(h, words, back, null),
        );

      const all = AsyncResult.all({
        self: h.queries.self,
        signIn: h.queries.signIn,
        identities: h.queries.identities,
        allowed: h.queries.allowed,
        phonePin: visit.site.phonePin ? h.queries.phonePin : AsyncResult.success(null),
      });

      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, all, ({ allowed, identities: known, phonePin: pin, self, signIn }) => {
              const parts = {
                person: { title: own.nameAndLanguage, form: changePerson(self) },
                email: { title: email.title, form: changeEmail(signIn.email) },
                phonePin: pin === null ? null : { title: phonePin.title, form: changePin(pin.isMade) },
                // The rules would refuse everyone else.
                removal: visit.person?.accounts === 0 ? { title: own.removeTitle, form: removal } : null,
                identities: hasServices ? { title: identities.title, form: changeIdentities(known) } : null,
                // Who has allowed none has nothing to see here, and learns of them where a program asks.
                applications: Array.isReadonlyArrayNonEmpty(allowed)
                  ? { title: programs.title, form: changeApplications(allowed) }
                  : null,
              };
              const isOwn = Schema.is(SignInPart);
              const open = edit === undefined || isOwn(edit) ? null : parts[edit];
              return h.div.class("stack").children(
                Entrance.Demand(h, words, signIn),
                Settings(h, words, { title: own.title }, [
                  {
                    name: own.nameAndLanguage,
                    icon: "badge",
                    state: line(self.name, endonyms[self.language]),
                    href: linkTo("person"),
                  },
                  {
                    name: email.title,
                    icon: "alternate_email",
                    state: line(
                      signIn.email,
                      visit.person?.isVerified === true ? email.isConfirmed : email.isUnconfirmed,
                    ),
                    href: linkTo("email"),
                  },
                  pin !== null && {
                    name: phonePin.title,
                    icon: "call",
                    state: pin.isMade ? phonePin.isMade : phonePin.isMissing,
                    href: linkTo("phonePin"),
                  },
                  parts.removal !== null && {
                    name: own.removeTitle,
                    icon: "person_remove",
                    state: own.isRemovable,
                    href: linkTo("removal"),
                  },
                ]),
                Protection(h, {
                  props: {
                    signIn,
                    open: isOwn(edit) ? edit : null,
                    links: Entrance.linksBy(linkTo),
                    back,
                    onward: visit.person?.needsSecondStep === true ? CustomerRoute.Accounts.href() : null,
                  },
                  onEmit: { Finished: () => Message.Saved() },
                }),
                (parts.identities !== null || parts.applications !== null) &&
                  Settings(h, words, { title: connected }, [
                    parts.identities !== null && {
                      name: identities.title,
                      icon: "link",
                      state: Array.isReadonlyArrayNonEmpty(known)
                        ? format.list(Array.map(known, ({ name }) => name))
                        : identities.none,
                      href: linkTo("identities"),
                    },
                    parts.applications !== null && {
                      name: programs.title,
                      icon: "apps",
                      state: format.list(Array.map(allowed, ({ name }) => name)),
                      href: linkTo("applications"),
                    },
                  ]),
                Front(h, {
                  props: { title: open?.title ?? null, name: "edit" },
                  slots: { form: h.div.key(edit ?? "none").children(open?.form) },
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
