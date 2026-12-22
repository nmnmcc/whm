/** Payment by bank transfer. The customer reads how to, and staff book the money when it arrives. */
import { Gateway, Plugin, Setting } from "@nmnmcc/wsctl/plugin";
import { Effect, Schema } from "effect";

import { texts } from "./texts.ts";

export const banktransfer = Gateway.make({
  settings: Schema.Struct({ instructions: Setting.Translated }),
  means: "transfer",
  open: ({ instructions }) =>
    Effect.succeed({ checkout: () => Effect.succeed({ _tag: "Instructions", text: instructions }) }),
});

export default Plugin.make({ name: "bank-transfer", texts, provides: { gateways: { banktransfer } } });
