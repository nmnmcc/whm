/** The form in front of the payment methods that adds one: with which provider, and what is wanted of it. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ProviderForm } from "#components/Element";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { OwnAddress } from "#components/PayMethods";
import { Words } from "#components/Words";
import { GatewayName } from "#domain/Modules";
import { Element, Keeping, KeepingWishes } from "#domain/Payments";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

class KeepPayMethod extends UiHttpApi.CommandService<KeepPayMethod>()("customer/KeepPayMethod", {
  ...commands,
  group: "billing",
  endpoint: "keepPayMethod",
  invalidates: () => [],
}) {}

const KeepForm = Form.make("KeepForm", {
  input: Schema.Struct({ gateway: GatewayName, ...KeepingWishes.fields, position: Schema.FiniteFromString }),
  command: KeepPayMethod,
  args: ({ gateway, ...wishes }) => ({ payload: { gateway, wishes } }),
});

const Message = UiSchema.TaggedEnum({ Begun: { keeping: Keeping } });

export const KeepMethod = Html.component({
  name: "KeepMethod",
  props: Schema.Struct({
    gateways: Schema.NonEmptyArray(GatewayName),
    /** How many are kept already. */
    kept: Schema.Int,
  }),
  /** The form of the provider in which the method is given, which only that provider can open. */
  model: Schema.Struct({ element: Schema.NullOr(Element) }),
  message: Message,
  reads: { words: Words, visit: Visit },
})
  .make({
    init: () => ({ element: null }),
    update: {
      Begun: ($, { keeping }) =>
        Keeping.match(keeping, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: ({ element }) => ({ element }),
        }),
    },
    view: (h, { element }) => {
      const { visit, words } = h.reads;
      const { payMethods: own, places } = words.messages.common;
      const { gateways, kept } = h.props;
      if (element !== null) return ProviderForm(h, { props: { element, label: own.keep } });
      return KeepForm(h, {
        props: {
          subject: null,
          initial: { gateway: gateways[0], name: "", position: `${kept}`, address: null },
          success: null,
        },
        onEmit: { Sent: ({ result }) => Message.Begun({ keeping: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            gateways.length > 1 &&
              fields.radios(fields.cell("gateway"), {
                label: own.way,
                options: Array.map(gateways, (value) => ({ value, label: moduleName(value, words.naming) })),
              }),
            fields.text(fields.cell("name"), { label: own.name }),
            kept > 0 &&
              fields.select(fields.cell("position"), {
                label: places.name,
                options: Array.makeBy(kept + 1, (value) => ({
                  value: `${value}`,
                  label: words.format.number(value + 1),
                })),
              }),
            OwnAddress(h, words, fields, fields.cell("address"), visit.reading.region),
            fields.finish(own.add, CustomerRoute.PayMethods.href()),
          );
        },
      });
    },
  })
  .pipe(Component.provide(KeepPayMethod.layer));
