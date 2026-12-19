/** Payment by bank transfer. The customer reads how to, and staff book the money when it arrives. */
import { Effect } from "effect";

import { define, type GatewayDriver } from "../Gateway.ts";

export const banktransfer: Effect.Effect<GatewayDriver> = Effect.succeed(
  define("banktransfer", ({ instructions }) => ({
    checkout: () => Effect.succeed({ _tag: "Instructions", text: instructions }),
  })),
);
