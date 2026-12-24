/** The form for the account of the operator at a module of a plugin: what it is told, and whether it is used. */
import { Array, Predicate, Record, Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import {
  AccountInput,
  AccountKind,
  blankSettings,
  GatewayView,
  ModuleName,
  ModuleView,
  notificationsPath,
  type Told,
} from "#domain/Modules";
import { addressIn } from "#domain/Site";

import { commands } from "../../Client.ts";
import { brought, ModuleFields } from "../../ModuleFields.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class SaveAccount extends UiHttpApi.CommandService<SaveAccount>()("staff/SaveAccount", {
  ...commands,
  group: "connections",
  endpoint: "saveAccount",
}) {}

/**
 * The form can hold the settings of any module. What is wrong with them is
 * said by the plugin that brings it, as only the server has its schema.
 */
const SettingsForm = Form.about("SettingsForm", Schema.Struct({ kind: AccountKind, name: ModuleName }), {
  input: AccountInput,
  command: SaveAccount,
  args: (payload, params) => ({ params, payload }),
  // Once they are stored, the secrets are not needed here any more.
  forget: (values) => ({ ...values, settings: Record.filter(values.settings, Predicate.not(Redacted.isRedacted)) }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const AccountForm = Html.component({
  name: "AccountForm",
  props: Schema.Struct({
    kind: AccountKind,
    account: ModuleView,
    /** What a payment provider sends notices about, if it does. */
    notifications: GatewayView.fields.notifications,
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { account, back, kind, notifications } = h.props;
      const { label, name } = account;
      const own = texts.setup.modules;
      const inputs = brought(words, account.fields);

      // A provider that sends all of its events has none to choose.
      const told = ({ events }: Told) =>
        h.section
          .class("notice stack")
          .children(
            h.p(h.strong(own.notifications)),
            h.p(own.address(words.translate(label))),
            h.p(Copyable(h, { key: "address", props: { text: addressIn(visit.site, notificationsPath(name)) } })),
            Array.isReadonlyArrayNonEmpty(events) && h.p(own.events),
            Array.isReadonlyArrayNonEmpty(events) &&
              h.ul(
                ...Array.map(events, (event) =>
                  h.li.key(event).children(Copyable(h, { key: event, props: { text: event } })),
                ),
              ),
          );

      return h.div.children(
        SettingsForm(h, {
          props: {
            subject: { kind, name },
            // Whoever fills it in for the first time wants to use it.
            initial: {
              enabled: account.settings === null || account.enabled,
              settings: account.settings ?? blankSettings(inputs),
            },
          },
          onEmit: { Sent: () => Message.Saved() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { settings } = form.whole.value;
            // What is stored was entered for the server that stood there, so another one needs its own.
            const isElsewhere = Array.some(
              inputs,
              ({ input, name: setting }) =>
                input._tag === "Address" && settings[setting] !== account.settings?.[setting],
            );
            return fields.form(
              ModuleFields(h, fields, fields.cell("settings"), {
                inputs,
                stored: isElsewhere ? [] : account.secrets,
                before:
                  notifications === null ? undefined : { setting: notifications.before, view: told(notifications) },
              }),
              fields.checkbox(fields.cell("enabled"), { label: own.use[kind] }),
              fields.finish(words.messages.common.save, back),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([SaveAccount.layer]));
