/** How wsctl finds out from outside whether a server works. */
import { Context, type Effect } from "effect";

import type { Vitals } from "#domain/Servers";
import type { HostName } from "#domain/Text";

import type { ModuleError } from "./ModuleError.ts";

export class Probe extends Context.Service<
  Probe,
  {
    /** Whether something takes connections there. */
    readonly isAnswering: (host: HostName, port: number) => Effect.Effect<boolean>;
    /** What a server tells about itself at an address. */
    readonly vitals: (address: URL, options: { readonly isVerified: boolean }) => Effect.Effect<Vitals, ModuleError>;
  }
>()("wsctl/server/modules/Probe") {}
