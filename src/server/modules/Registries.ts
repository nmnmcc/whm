/**
 * How wsctl asks registries themselves about names, without a registrar between:
 * over RDAP (RFC 9083), and over WHOIS (RFC 3912) where a registry has nothing
 * else. What the answers mean is not decided here.
 */
import { Context, type Effect, type Option, String } from "effect";

import type { HostName } from "#domain/Text";

import type { Answer } from "./Http.ts";
import type { ModuleError } from "./ModuleError.ts";

export class Registries extends Context.Service<
  Registries,
  {
    /** The RDAP server that IANA lists for a top-level domain, such as `com` or `uk` (RFC 9224). */
    readonly rdapServer: (topLevel: string) => Effect.Effect<Option.Option<URL>, ModuleError>;
    /** Asks an RDAP server about a domain, at `domain/<name>` below its address. */
    readonly rdap: (server: URL, name: HostName) => Effect.Effect<Answer, ModuleError>;
    /** Asks a WHOIS server on port 43, and reads its answer to the end. */
    readonly whois: (server: HostName, name: HostName) => Effect.Effect<string, ModuleError>;
  }
>()("wsctl/server/modules/Registries") {}

/** Where `rdap` asks about a name. The address of a server ends with a slash, though not every list says so. */
export const rdapAddress = (server: URL, name: HostName): URL =>
  new URL(`domain/${name}`, String.endsWith("/")(server.href) ? server : `${server.href}/`);
