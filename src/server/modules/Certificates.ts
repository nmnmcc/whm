/** How wsctl reads the certificates that websites show, and what it makes of them. */
import type { PeerCertificate } from "node:tls";

import { Array, Context, DateTime, type Effect, Option, String } from "effect";

import type { Certificate, Unread } from "#domain/Hosted";
import type { HostName } from "#domain/Text";

export class Certificates extends Context.Service<
  Certificates,
  {
    /**
     * What the server at an address shows for a name on port 443. It does not
     * fail: a certificate that cannot be read is `Missing`, with the reason.
     */
    readonly read: (name: HostName, address: string) => Effect.Effect<Certificate>;
  }
>()("wsctl/server/modules/Certificates") {}

/** What fits into a record. Names and reasons are far shorter, but come from elsewhere. */
const said = String.slice(0, 300);

export const missing = (reason: Unread, detail: string | null = null): Certificate => ({
  _tag: "Missing",
  reason,
  detail: detail === null ? null : said(detail),
});

/** One field of the name of an issuer. A certificate may repeat a field, which is then a list. */
const fieldOf = (value: string | ReadonlyArray<string> | undefined): string =>
  value === undefined ? "" : typeof value === "string" ? value : Array.join(value, ", ");

/** The organization that issued a certificate, or its common name. */
export const issuerOf = ({ issuer }: Pick<PeerCertificate, "issuer">): string =>
  said(fieldOf(issuer.O) || fieldOf(issuer.CN));

/** What a certificate says, as TLS libraries describe it. */
export interface Shown {
  readonly issuer: string;
  /** As in `Mar 14 12:00:00 2027 GMT`. */
  readonly validTo: string;
}

/**
 * A certificate that was shown for a name. Its problem is why the library did
 * not trust it, or why it is not for this name.
 */
export const certificateOf = ({ issuer, validTo }: Shown, problem: string | null): Certificate =>
  Option.match(DateTime.make(validTo), {
    onNone: () => missing("no_end"),
    onSome: (validUntil) => ({
      _tag: "Shown",
      issuer,
      validUntil: DateTime.toUtc(validUntil),
      problem: problem === null ? null : said(problem),
    }),
  });
