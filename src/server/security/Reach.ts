/**
 * Where wsctl goes when someone types in an address. Whoever may enter one,
 * such as that of a web hook, shall not learn with it what listens beside
 * wsctl or in its network, so such an address leads to the internet only.
 */
import { Array, Config, Context, Effect, Layer, Result, Schema, String } from "effect";
import { IpNetwork, NetAddress } from "effect/net";

import { isPublic } from "../modules/Internet.ts";

const isAmong = (networks: ReadonlyArray<IpNetwork.IpNetwork>, address: NetAddress.IpAddress): boolean =>
  Array.some(networks, (network) => IpNetwork.contains(network, address));

/** The networks besides the internet that such an address may lead to. */
export class Reach extends Context.Service<
  Reach,
  {
    /** Whether there is any besides the internet, in which case an address may do without encryption. */
    readonly isWider: boolean;
    /** Whether a connection may be made to an address. One without encryption never goes through the internet. */
    readonly admits: (address: string, isEncrypted: boolean) => boolean;
  }
>()("wsctl/server/security/Reach") {
  static readonly within = (networks: ReadonlyArray<IpNetwork.IpNetwork>) =>
    Reach.of({
      isWider: Array.isReadonlyArrayNonEmpty(networks),
      admits: (text, isEncrypted) => {
        const address = String.replace(/^\[(.*)\]$/, "$1")(text);
        return Result.match(NetAddress.ipFromString(address), {
          onFailure: () => false,
          onSuccess: (ip) => isAmong(networks, ip) || (isEncrypted && isPublic(address)),
        });
      },
    });

  /**
   * `WSCTL_HOOK_NETWORKS` lists networks of the operator that hooks may lead to
   * as well, such as `10.0.5.0/24`. Only whoever runs wsctl can say so, and not
   * those who may edit hooks.
   */
  static readonly layer = Layer.effect(
    this,
    Effect.map(
      Config.Array(Schema.IpNetworkFromString, "WSCTL_HOOK_NETWORKS").pipe(Config.withDefault([])),
      Reach.within,
    ),
  );
}
