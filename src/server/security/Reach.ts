/**
 * Where wsctl goes when someone types in an address. Whoever may enter one,
 * such as that of a web hook, shall not learn with it what listens beside
 * wsctl or in its network, so such an address leads to the internet only.
 */
import { Array, Context, Effect, Layer, Result } from "effect";
import { IpNetwork, NetAddress } from "effect/net";

import * as Variables from "../Variables.ts";

/**
 * What IANA sets aside of IPv4 for one's own machine and network, or for no one.
 *
 * https://www.iana.org/assignments/iana-ipv4-special-registry
 */
const ownNetworks = Array.map(
  [
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.88.99.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "224.0.0.0/3",
  ],
  IpNetwork.fromStringUnsafe,
);

/**
 * What it sets aside for documentation, and for ways of tunnelling into other networks: of IPv4, and of the part of
 * IPv6 that is given out.
 *
 * https://www.iana.org/assignments/iana-ipv6-special-registry
 */
const setAside = Array.map(
  ["192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"],
  IpNetwork.fromStringUnsafe,
);

/** Of IPv6, only these are given out at all. Everything else there leads nowhere on the internet. */
const givenOut = IpNetwork.fromStringUnsafe("2000::/3");

const isAmong = (networks: ReadonlyArray<IpNetwork.IpNetwork>, address: NetAddress.IpAddress): boolean =>
  Array.some(networks, (network) => IpNetwork.contains(network, address));

/**
 * Whether an address is one of a machine or of a network of its own, which only who is in it has to do with. Of IPv6,
 * only `2000::/3` is given out, so that `fc00::/7` and `fe80::/10` are such, too.
 */
export const isOfOwnNetwork = (address: string): boolean =>
  Result.match(NetAddress.ipFromString(address), {
    onFailure: () => true,
    onSuccess: (ip) => isAmong(ownNetworks, ip) || (!NetAddress.isIpv4Address(ip) && !IpNetwork.contains(givenOut, ip)),
  });

/** Whether an address is one on the internet. */
export const isPublic = (address: string): boolean =>
  !isOfOwnNetwork(address) &&
  Result.match(NetAddress.ipFromString(address), {
    onFailure: () => false,
    onSuccess: (ip) => !isAmong(setAside, ip),
  });

/** The networks besides the internet that such an address may lead to. */
export class Reach extends Context.Service<
  Reach,
  {
    /** Whether there is any besides the internet, in which case an address may do without encryption. */
    readonly isWider: boolean;
    /** Whether a connection may be made to an IP address. One without encryption never goes through the internet. */
    readonly admits: (address: string, isEncrypted: boolean) => boolean;
  }
>()("wsctl/server/security/Reach") {
  static readonly within = (networks: ReadonlyArray<IpNetwork.IpNetwork>) =>
    Reach.of({
      isWider: Array.isReadonlyArrayNonEmpty(networks),
      admits: (address, isEncrypted) =>
        Result.match(NetAddress.ipFromString(address), {
          onFailure: () => false,
          onSuccess: (ip) => isAmong(networks, ip) || (isEncrypted && isPublic(address)),
        }),
    });

  /**
   * `WSCTL_REACHABLE_NETWORKS` lists networks of the operator that hooks and
   * plugins may go to as well, such as `10.0.5.0/24`. Only whoever runs wsctl
   * can say so, and not those who may edit hooks or write plugins.
   */
  static readonly layer = Layer.effect(this, Effect.map(Variables.reachableNetworks.config, Reach.within));
}
