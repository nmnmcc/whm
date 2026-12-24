/** Payment by bank transfer. The customer reads where to send the money, and staff book it when it arrives. */
import { Gateway, Plugin, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Schema } from "effect";

import { texts } from "./texts.ts";

export const banktransfer = Gateway.make({
  settings: Schema.Struct({
    holder: Setting.Line,
    account: Setting.Line,
    bank: Setting.OptionalLine,
    bic: Setting.OptionalLine,
    instructions: Setting.OptionalTranslated,
  }),
  means: "transfer",
  open: ({ account, bank, bic, holder, instructions }) =>
    Effect.succeed({ instructions: { payee: { holder, number: account, bank, bic }, text: instructions } }),
});

export default Plugin.make({ name: "bank-transfer", texts, provides: { gateways: { banktransfer } } });
