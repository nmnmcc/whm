/** How wsctl looks whether the address of something on the internet still leads there. */
import { Context, type Effect } from "effect";

import type { ModuleError } from "./ModuleError.ts";

export class Links extends Context.Service<
  Links,
  {
    /** The status with which the server of an address answers. What is there is not loaded. */
    readonly ask: (address: URL) => Effect.Effect<number, ModuleError>;
  }
>()("wsctl/server/modules/Links") {}
