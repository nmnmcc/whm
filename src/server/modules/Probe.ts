/** How wsctl finds out from outside whether a server works. */
import { Context, type Effect } from "effect";

import type { Fingerprint, Vitals } from "#domain/Servers";
import type { HostName } from "#domain/Text";

import type { ModuleError } from "./ModuleError.ts";

export class Probe extends Context.Service<
  Probe,
  {
    /** Whether something takes connections there. */
    readonly isAnswering: (host: HostName, port: number) => Effect.Effect<boolean>;
    /** What a server tells about itself at an address, with the certificate of its panel. */
    readonly vitals: (
      address: URL,
      server: { readonly verified: boolean; readonly fingerprint: Fingerprint | null },
    ) => Effect.Effect<Vitals, ModuleError>;
  }
>()("wsctl/server/modules/Probe") {}
