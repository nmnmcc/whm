/**
 * How the customer gets in: into the control panel with one press, and with
 * other programs by what those ask for.
 */
import { Array, Option, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Look } from "#components/Button";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Hosts } from "#components/Hosts";
import { Leave } from "#components/Leave";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { Shortcut } from "#domain/Modules";
import { minimumLength, NewPassword } from "#domain/Password";
import { HostName } from "#domain/Text";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetAbilities } from "./Abilities.ts";

class SignInToPanel extends UiHttpApi.CommandService<SignInToPanel>()("customer/SignInToPanel", {
  ...commands,
  group: "services",
  endpoint: "signIn",
  invalidates: () => [],
}) {}
class SetPanelPassword extends UiHttpApi.CommandService<SetPanelPassword>()("customer/SetPanelPassword", {
  ...commands,
  group: "services",
  endpoint: "setPassword",
  invalidates: () => [],
}) {}
class NewPanelPassword extends UiHttpApi.CommandService<NewPanelPassword>()("customer/NewPanelPassword", {
  ...commands,
  group: "services",
  endpoint: "newPassword",
  invalidates: () => [],
}) {}

/** Asks the panel for an address at which one is signed in. */
const SignInButton = Action.make("SignInButton", Schema.Struct({ id: ServiceId, to: Schema.NullOr(Shortcut) }), {
  command: SignInToPanel,
  args: ({ id, to }) => ({ params: { id }, query: to === null ? {} : { to } }),
});
const PasswordForm = Form.about("PasswordForm", ServiceId, {
  input: Schema.Struct({ password: NewPassword }),
  command: SetPanelPassword,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

/** A password that the panel chooses, which is shown once. */
const PanelPassword = Revealed.make("PanelPassword", ServiceId, {
  command: NewPanelPassword,
  args: (id) => ({ params: { id } }),
  secretOf: ({ password }) => password,
});

const { Service: address } = Router.navigable(CustomerRoute);

const Opened = UiSchema.TaggedEnum({ SignedIn: { url: Schema.URL } });

/** Signs in to the first page of the panel, or directly to a part of it. */
export const OpenPanel = Html.component({
  name: "OpenPanel",
  props: Schema.Struct({ id: ServiceId, to: Schema.NullOr(Shortcut), label: Schema.String, look: Look }),
  model: Schema.Null,
  message: Opened,
})
  .make({
    init: () => null,
    update: { SignedIn: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { id, label, look, to } = h.props;
      return SignInButton(h, {
        props: { subject: { id, to }, label, look },
        onEmit: { Done: ({ result }) => Opened.SignedIn({ url: result }) },
      });
    },
  })
  .pipe(Component.provide(SignInToPanel.layer));

/** The way into the panel, for whoever may take it, once the panel says that there is one. */
export const Entrance = Html.component({
  name: "Entrance",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
  queries: { abilities: { query: GetAbilities, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      h.div.class("as-is").children(
        Option.exists(AsyncResult.value(h.queries.abilities), ({ login }) => login) &&
          OpenPanel(h, {
            props: { id: h.props.id, to: null, label: h.reads.texts.services.panel.open, look: "main" },
          }),
      ),
  })
  .pipe(Component.provide(GetAbilities.layer));

const Message = UiSchema.TaggedEnum({ Changed: {} });

export const Access = Html.component({
  name: "Access",
  props: Schema.Struct({
    id: ServiceId,
    /** What the service is called, where a new password is asked for once more. */
    title: Schema.String,
    /** Whether it has a panel that the reader may be signed in to, and may set the password of, which is as much. */
    mayOpen: Schema.Boolean,
    username: Schema.String,
    server: Schema.NullOr(HostName),
    ip: Schema.String,
    nameservers: Schema.Array(HostName),
    /** Whether the form for another password is open. */
    isChanging: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    abilities: {
      query: GetAbilities,
      args: ({ props: { id, mayOpen } }) => (mayOpen ? { params: { id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Changed: ($) => $.run(address.push({ params: { id: $.props.id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { panel: own, service } = texts.services;
      const { id, ip, isChanging, mayOpen, nameservers, server, title, username } = h.props;
      const found = AsyncResult.value(h.queries.abilities);
      const password = Option.getOrNull(Option.map(found, (abilities) => abilities.password));
      const copied = (key: string, text: string) => (text === "" ? null : Copyable(h, { key, props: { text } }));

      const shortcuts = Option.match(found, {
        onNone: () =>
          AsyncResult.isFailure(h.queries.abilities)
            ? h.p.class("faint").children(own.unreachable)
            : h.p.class("loading").attr("role", "status").children(words.messages.common.loading),
        onSome: ({ shortcuts: parts }) =>
          Array.isReadonlyArrayNonEmpty(parts) &&
          h.nav
            .attr("aria-label", own.shortcuts)
            .class("row")
            .children(
              ...Array.map(parts, (to) =>
                OpenPanel(h, { key: to, props: { id, to, label: own.shortcut[to], look: "text" } }),
              ),
            ),
      });

      const passwordForm = PasswordForm(h, {
        props: { success: own.passwordDone, subject: id, initial: { password: Redacted.make("") } },
        onEmit: { Sent: () => Message.Changed() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.password(fields.cell("password"), {
              label: own.password,
              hint: own.passwordHint(words.format.number(minimumLength)),
              autocomplete: "new-password",
            }),
            fields.finish(own.passwordSave, CustomerRoute.Service.href({ params: { id } })),
          );
        },
      });

      return h.section.class("card stack").children(
        h.h2(service.access),
        mayOpen && shortcuts,
        Facts(h, [
          [service.username, copied("username", username)],
          [
            service.password,
            password === "panel"
              ? PanelPassword(h, {
                  props: {
                    id,
                    label: own.newPassword,
                    doubt: { question: own.newPasswordQuestion(title), consequence: own.newPasswordConsequence },
                  },
                })
              : password === "reader"
                ? h.a
                    .attr("href", CustomerRoute.Service.href({ params: { id }, search: { form: "password" } }))
                    .children(own.changePassword)
                : null,
          ],
          [
            service.server,
            // One of the name servers may be the same host.
            server === null
              ? null
              : Copyable(h, {
                  key: "server",
                  props: { text: words.format.host(server), copied: server, isName: true },
                }),
          ],
          [service.ip, copied("ip", ip)],
          [service.nameservers, Array.isReadonlyArrayEmpty(nameservers) ? null : Hosts(h, words, nameservers)],
        ]),
        Front(h, {
          key: "password",
          props: { title: isChanging && password === "reader" ? own.changePassword : null, name: "form" },
          slots: { form: passwordForm },
        }),
      );
    },
  })
  .pipe(Component.provide([GetAbilities.layer, SetPanelPassword.layer, NewPanelPassword.layer]));
