/** The form for the account of the operator at one payment provider, drawn from what its plugin asks for. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { GatewayView, ModuleInput, notificationsPath, type Told } from "#domain/Modules";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { brought } from "../../ModuleFields.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountInputs, valuesOf, withoutSecrets } from "./ModuleForm.ts";

export class ListGateways extends UiHttpApi.QueryService<ListGateways>()("staff/ListGateways", {
  ...queries,
  group: "setup",
  endpoint: "gateways",
}) {}
class SaveGateway extends UiHttpApi.CommandService<SaveGateway>()("staff/SaveGateway", {
  ...commands,
  group: "setup",
  endpoint: "saveGateway",
}) {}

/**
 * The form can hold the settings of any payment provider. What is wrong with
 * them is said by the plugin that brings it, as only the server has its schema.
 */
const GatewayForm = Form.make("GatewayForm", {
  input: ModuleInput,
  command: SaveGateway,
  args: (payload) => ({ payload }),
  forget: withoutSecrets,
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const GatewayAccount = Html.component({
  name: "GatewayAccount",
  props: Schema.Struct({
    account: GatewayView,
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
      const { account, back } = h.props;
      const { fields, label, name, notifications } = account;
      const own = texts.setup.modules;
      const inputs = brought(words, fields);

      // A provider that sends all of its events has none to choose.
      const told = ({ events }: Told) =>
        h.section
          .class("notice stack")
          .children(
            h.h3(own.notifications),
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
        GatewayForm(h, {
          props: { subject: null, initial: valuesOf(account, inputs) },
          onEmit: { Sent: () => Message.Saved() },
          view: (form) =>
            AccountInputs(h, words, texts, form, {
              account,
              inputs,
              enabled: { label: own.offer },
              href: back,
              before: notifications === null ? undefined : { setting: notifications.before, view: told(notifications) },
            }),
        }),
      );
    },
  })
  .pipe(Component.provide([SaveGateway.layer]));
