/**
 * Where wsctl goes when someone types in an address. Whoever may enter one,
 * such as that of a web hook, shall not learn with it what listens beside
 * wsctl or in its network, so such an address leads to the internet only.
 */
import { Array, Config, Context, Effect, Layer, Result, Schema, String } from "effect";
import { IpNetwork, NetAddress } from "effect/net";

/**
 * What the registries of IANA keep for other purposes than the internet, or
 * for ways into it that hide another address. Of IPv6, only `2000::/3` is
 * given out at all.
 */
const special = Array.map(
  [
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.88.99.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "224.0.0.0/3",
    "2001::/23",
    "2001:db8::/32",
    "2002::/16",
    "3fff::/20",
  ],
  IpNetwork.fromStringUnsafe,
);
const givenOut = IpNetwork.fromStringUnsafe("2000::/3");

const isAmong = (networks: ReadonlyArray<IpNetwork.IpNetwork>, address: NetAddress.IpAddress): boolean =>
  Array.some(networks, (network) => IpNetwork.contains(network, address));

export const isPublic = (address: NetAddress.IpAddress): boolean =>
  !isAmong(special, address) && (NetAddress.isIpv4Address(address) || isAmong([givenOut], address));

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
      admits: (text, isEncrypted) =>
        Result.match(NetAddress.ipFromString(String.replace(/^\[(.*)\]$/, "$1")(text)), {
          onFailure: () => false,
          onSuccess: (address) => isAmong(networks, address) || (isEncrypted && isPublic(address)),
        }),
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
