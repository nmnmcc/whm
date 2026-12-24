/** How the invoices of the account are paid by themselves, which its customer decides. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";
import { Charging, OwnCharging } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

export class GetCharging extends UiHttpApi.QueryService<GetCharging>()("customer/GetCharging", {
  ...queries,
  group: "billing",
  endpoint: "charging",
}) {}
class ChooseCharging extends UiHttpApi.CommandService<ChooseCharging>()("customer/ChooseCharging", {
  ...commands,
  group: "billing",
  endpoint: "chooseCharging",
}) {}

/** The switch that has credit pay new invoices, on its own. */
const CreditToggle = Toggle.make("CreditToggle", Charging, (charging, usesCredit) =>
  ChooseCharging.make({ payload: { ...charging, usesCredit } }),
).pipe(Component.provide(ChooseCharging.layer));

export const CreditSwitch = Html.component({
  name: "CreditSwitch",
  props: OwnCharging,
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { credit: own } = h.reads.texts.billing;
    return CreditToggle(h, {
      props: {
        subject: h.props,
        id: "automatic-credit",
        isOn: h.props.usesCredit,
        isOff: false,
        label: own.automatic,
        isBare: true,
        told: { on: own.turnedOn, off: own.turnedOff },
      },
    });
  },
});

const ChargingForm = Form.about("ChargingForm", Schema.Null, {
  input: Charging,
  command: ChooseCharging,
  args: (payload) => ({ payload }),
});
const filled = Form.filled(Charging);

export const ChargingRules = Html.component({
  name: "ChargingRules",
  props: OwnCharging,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { credit, payMethods: own } = texts.billing;
      const { currency } = h.props;
      return ChargingForm(h, {
        props: {
          subject: null,
          initial: filled(Struct.omit(h.props, ["currency"])),
          success: words.messages.common.saved,
        },
        view: (form) => {
          const fields = Fields.of(h, words, form, "rows");
          return fields.sheet(
            fields.group(
              "charging",
              { label: own.settings },
              fields.checkbox(fields.cell("isAutomatic"), { label: own.automatic }),
              fields.optionalInteger(fields.cell("noticeDays"), {
                label: own.notice,
                unit: own.days,
                none: own.none,
              }),
              fields.optionalAmount(fields.cell("limit"), currency, { label: own.limit, none: own.none }),
              fields.checkbox(fields.cell("usesCredit"), { label: credit.automatic }),
              fields.checkbox(fields.cell("chargesNext"), { label: own.next }),
            ),
            fields.save("side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(ChooseCharging.layer));
