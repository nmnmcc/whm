/**
 * What can be done at the control panel of a service. The panel may be slow or
 * not answer at all, so each part comes by itself, and the page is there
 * without them.
 */
import { Array, Option, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Query, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Everything } from "#components/Everything";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import * as Revealed from "#components/Revealed";
import { Badge, Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Unfold } from "#components/Unfold";
import { type Wording, Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { Shortcut } from "#domain/Modules";
import { minimumLength, NewPassword } from "#domain/Password";
import { NewMailbox } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands, outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Machine } from "./Machine.ts";

class GetAbilities extends UiHttpApi.QueryService<GetAbilities>()("customer/GetAbilities", {
  ...outside,
  group: "services",
  endpoint: "abilities",
  staleTime: "5 minutes",
}) {}
class GetUsage extends UiHttpApi.QueryService<GetUsage>()("customer/GetUsage", {
  ...outside,
  group: "services",
  endpoint: "usage",
  staleTime: "5 minutes",
}) {}
class SignInToPanel extends UiHttpApi.CommandService<SignInToPanel>()("customer/SignInToPanel", {
  ...commands,
  group: "services",
  endpoint: "signIn",
  invalidates: () => [],
}) {}
/** What a new mailbox makes old. The rest of the panel stays as it is, as each part of it asks the panel again. */
const Mailboxes = Query.Tag("mailboxes");
class GetMailboxes extends UiHttpApi.QueryService<GetMailboxes>()("customer/GetMailboxes", {
  ...outside,
  group: "services",
  endpoint: "mailboxes",
  staleTime: "5 minutes",
  tags: [Everything, Mailboxes],
}) {}
class AddMailbox extends UiHttpApi.CommandService<AddMailbox>()("customer/AddMailbox", {
  ...commands,
  group: "services",
  endpoint: "addMailbox",
  invalidates: () => [Mailboxes],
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

/** Signs in to the first page of the panel, or directly to a part of it. */
const OpenButton = Action.make("OpenButton", Schema.Struct({ id: ServiceId, to: Schema.NullOr(Shortcut) }), {
  command: SignInToPanel,
  args: ({ id, to }) => ({ params: { id }, query: to === null ? {} : { to } }),
});
const MailboxForm = Form.about("MailboxForm", ServiceId, {
  input: NewMailbox,
  command: AddMailbox,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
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

const sizeOf = ({ format }: Wording, megabytes: number) => format.fileSize(megabytes * 2 ** 20);

/** How much of a size is used, and of which limit. */
const usedOf =
  (words: Wording, { services: { panel: own } }: CustomerTexts) =>
  (megabytes: number | null, limit: number | null) =>
    megabytes === null
      ? null
      : limit === null
        ? own.unlimited(sizeOf(words, megabytes))
        : own.of(sizeOf(words, megabytes), sizeOf(words, limit));

const Usage = Html.component({
  name: "Usage",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { usage: { query: GetUsage, args: ({ props: { id } }) => ({ params: { id } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { panel: own } = texts.services;
    const used = usedOf(words, texts);
    return h.div.attr("aria-live", "polite").children(
      AsyncResult.match(h.queries.usage, {
        onInitial: () => h.p.class("loading").children(words.messages.common.loading),
        onFailure: () => h.p.class("faint").children(own.unknown),
        onSuccess: ({ value: { diskLimit, diskMegabytes, trafficLimit, trafficMegabytes } }) =>
          Facts(h, [
            [own.disk, used(diskMegabytes, diskLimit)],
            [own.traffic, used(trafficMegabytes, trafficLimit)],
          ]),
      }),
    );
  },
});

/** The mailboxes of the account, among which a new one appears. */
const MailboxList = Html.component({
  name: "MailboxList",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mailboxes: { query: GetMailboxes, args: ({ props: { id } }) => ({ params: { id } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { panel: own } = texts.services;
    const used = usedOf(words, texts);
    return h.div.attr("aria-live", "polite").children(
      AsyncResult.match(h.queries.mailboxes, {
        onInitial: () => h.p.class("loading").children(words.messages.common.loading),
        onFailure: () => h.p.class("faint").children(own.mailboxesUnknown),
        onSuccess: ({ value }) =>
          Table(h, words, {
            rows: value,
            key: ({ address }) => address,
            empty: { text: own.noMailboxes, add: null },
            columns: [
              {
                name: own.mailboxAddress,
                cell: ({ address, suspended }) =>
                  suspended ? h.span(`${address} `, Badge(h, "warn", own.mailboxSuspended)) : address,
              },
              {
                name: own.mailboxUsed,
                cell: ({ quotaMegabytes, usedMegabytes }) => used(usedMegabytes, quotaMegabytes),
                needsName: true,
              },
            ],
          }),
      }),
    );
  },
});

const Message = UiSchema.TaggedEnum({ SignedIn: { url: Schema.URL } });

export const Panel = Html.component({
  name: "Panel",
  props: Schema.Struct({
    id: ServiceId,
    /** What the service is called, where reinstalling its machine is asked for once more. */
    title: Schema.String,
    /** Whether the reader may be signed in to the panel, and set its password, which is as much. */
    mayOpen: Schema.Boolean,
    /** Whether they may have something done to the machine. */
    mayChange: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { abilities: { query: GetAbilities, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: { SignedIn: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { panel: own } = texts.services;
      const { id, mayChange, mayOpen, title } = h.props;
      // What the panel can do, as far as the reader may have it done.
      const found = Option.map(AsyncResult.value(h.queries.abilities), (abilities) => ({
        ...abilities,
        login: abilities.login && mayOpen,
        shortcuts: mayOpen ? abilities.shortcuts : [],
        mailboxes: abilities.mailboxes && mayOpen,
        listsMailboxes: abilities.listsMailboxes && mayOpen,
        password: mayOpen ? abilities.password : null,
        actions: mayChange ? abilities.actions : [],
      }));
      const hasNone = Option.exists(
        found,
        ({ actions, listsMailboxes, login, mailboxes, password, usage }) =>
          !(
            login ||
            mailboxes ||
            listsMailboxes ||
            password !== null ||
            usage ||
            Array.isReadonlyArrayNonEmpty(actions)
          ),
      );
      const signedIn = { Done: ({ result }: { readonly result: URL }) => Message.SignedIn({ url: result }) };
      if (hasNone) return h.section.attr("hidden", "");
      return h.section.class("stack").children(
        h.h2(own.title),
        Option.match(found, {
          onNone: () =>
            AsyncResult.isFailure(h.queries.abilities)
              ? h.p.class("faint").children(own.unreachable)
              : h.p.class("loading").attr("role", "status").children(words.messages.common.loading),
          onSome: ({ actions, listsMailboxes, login, mailboxes, password, shortcuts, usage }) =>
            h.div.class("stack").children(
              login &&
                OpenButton(h, {
                  props: { subject: { id, to: null }, label: own.open, look: "primary" },
                  onEmit: signedIn,
                }),
              Array.isReadonlyArrayNonEmpty(shortcuts) &&
                h.nav
                  .attr("aria-label", own.shortcuts)
                  .class("row")
                  .children(
                    ...Array.map(shortcuts, (to) =>
                      OpenButton(h, {
                        key: to,
                        props: { subject: { id, to }, label: own.shortcut[to], look: "plain" },
                        onEmit: signedIn,
                      }),
                    ),
                  ),
              usage && Usage(h, { props: { id } }),
              Array.isReadonlyArrayNonEmpty(actions) && Machine(h, { props: { id, title, actions } }),
              listsMailboxes && h.div.class("stack").children(h.h3(own.mailboxes), MailboxList(h, { props: { id } })),
              mailboxes &&
                Unfold(
                  h,
                  own.newMailbox,
                  MailboxForm(h, {
                    props: {
                      success: own.mailboxDone,
                      subject: id,
                      initial: { name: "", password: Redacted.make(""), quotaMegabytes: null },
                    },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        // A panel that makes mailboxes has a domain, and the title is that domain.
                        fields.text(fields.cell("name"), { label: own.mailboxName(title) }),
                        fields.password(fields.cell("password"), {
                          label: own.mailboxPassword,
                          hint: own.mailboxPasswordHint(words.format.number(minimumLength)),
                          autocomplete: "new-password",
                        }),
                        fields.optionalInteger(fields.cell("quotaMegabytes"), {
                          label: own.mailboxQuota,
                          none: own.mailboxUsualQuota,
                          unit: own.megabytes,
                        }),
                        fields.submit(own.mailboxSave),
                      );
                    },
                  }),
                ),
              password === "panel" &&
                Unfold(
                  h,
                  own.changePassword,
                  PanelPassword(h, {
                    props: {
                      id,
                      label: own.newPassword,
                      hint: own.newPasswordHint,
                      doubt: { question: own.newPasswordQuestion(title), consequence: own.newPasswordConsequence },
                    },
                  }),
                ),
              password === "reader" &&
                Unfold(
                  h,
                  own.changePassword,
                  PasswordForm(h, {
                    props: { success: own.passwordDone, subject: id, initial: { password: Redacted.make("") } },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.password(fields.cell("password"), {
                          label: own.password,
                          hint: own.passwordHint(words.format.number(minimumLength)),
                          autocomplete: "new-password",
                        }),
                        fields.submit(own.passwordSave),
                      );
                    },
                  }),
                ),
            ),
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      GetAbilities.layer,
      GetUsage.layer,
      GetMailboxes.layer,
      SignInToPanel.layer,
      AddMailbox.layer,
      SetPanelPassword.layer,
      NewPanelPassword.layer,
    ]),
  );
