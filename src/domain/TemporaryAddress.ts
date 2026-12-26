/** Addresses that customers choose below a name of the operator, for what has no domain of its own yet. */
import { Array, Number, pipe, String } from "effect";

import type { HostName } from "./Text.ts";
import type { ProductKind } from "./Vocabulary.ts";

/** How long the part is that customers choose. */
export const shortestAddress = 3;
export const longestAddress = 63;

const chosen = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/u;

/** What people would take for a page of the operator, and what programs look for by themselves. */
const reserved = [
  "account",
  "admin",
  "api",
  "autoconfig",
  "autodiscover",
  "billing",
  "cpanel",
  "ftp",
  "imap",
  "login",
  "mail",
  "ns1",
  "ns2",
  "pop",
  "pop3",
  "secure",
  "smtp",
  "status",
  "support",
  "webmail",
  "whm",
  "www",
];

/** What says of a product for which names it is ordered. */
export interface Naming {
  readonly kind: ProductKind;
  readonly requireDomain: boolean;
  readonly temporaryUnder: HostName | null;
}

/** The name below which a product gives such addresses. A server has a host name of its own. */
export const givenUnder = ({ kind, temporaryUnder }: Naming): HostName | null =>
  kind === "server" ? null : temporaryUnder;

/** Whether a product is only ordered for a name, whichever that is. */
export const needsName = (product: Naming): boolean => product.requireDomain || givenUnder(product) !== null;

/** Whether a name is below another one, or the same. */
export const isWithin = (name: string, above: HostName): boolean =>
  name === above || String.endsWith(`.${above}`)(name);

/** What somebody has chosen of an address below a name. */
export const chosenOf = (address: string, above: HostName): string =>
  isWithin(address, above) ? String.slice(0, -(above.length + 1))(address) : address;

/** Whether a name is such an address below another one, whoever has it. */
export const isTemporary = (address: HostName, above: HostName): boolean =>
  isWithin(address, above) &&
  pipe(
    chosenOf(address, above),
    (part) =>
      Number.between({ minimum: shortestAddress, maximum: longestAddress })(part.length) &&
      chosen.test(part) &&
      !String.startsWith("xn--")(part) &&
      !Array.contains(reserved, part),
  );
