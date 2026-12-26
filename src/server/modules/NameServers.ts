/** How wsctl asks certain name servers, such as those that a domain shall be led to, before the rest of the world asks them. */
import { Context, type Effect, type Option, type Scope, String } from "effect";
import type * as Dns from "effect/net/Dns";

import type { SigningKey } from "#domain/Signing";
import type { HostName } from "#domain/Text";

/** A name from a record as people write it. There it has a dot at its end, which says that nothing follows. */
export const withoutDot = String.replace(/(?<=.)\.$/u, "");

export class NameServers extends Context.Service<
  NameServers,
  {
    /** Asks these and no others. Nothing if none of them has an address on the internet. */
    readonly among: (
      names: ReadonlyArray<HostName>,
    ) => Effect.Effect<Option.Option<Dns.Dns["Service"]>, never, Scope.Scope>;
    /** The keys with which all of these that answer sign a domain at this moment. Nothing if none of them answers. */
    readonly keysOf: (
      names: ReadonlyArray<HostName>,
      domain: HostName,
    ) => Effect.Effect<Option.Option<ReadonlyArray<SigningKey>>>;
  }
>()("wsctl/server/modules/NameServers") {}
