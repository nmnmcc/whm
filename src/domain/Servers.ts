/** The servers on which services are set up, as staff edit them. */
import { Result, Schema, Struct } from "effect";
import { NetAddress } from "effect/net";

import { Price } from "./Amount.ts";
import { Nameservers } from "./Cart.ts";
import { ServerId } from "./Ids.ts";
import { PanelName, Secret } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { HostName, Line, OptionalLine, WebAddress } from "./Text.ts";
import { ServerCheck } from "./Vocabulary.ts";

/** The SHA-256 fingerprint of a certificate, as Node.js writes it: pairs of hexadecimal digits with colons between them. */
export const Fingerprint = Schema.String.check(
  Schema.isPattern(/^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/, expects("certificate_fingerprint")),
).pipe(Schema.brand("Fingerprint"));
export type Fingerprint = typeof Fingerprint.Type;

const server = {
  name: Line,
  hostname: HostName,
  /** The address of shared accounts, which customers lead their domains to. */
  ip: OptionalLine.check(
    Schema.makeFilter((text) => text === "" || Result.isSuccess(NetAddress.ipFromString(text)), expects("ip_address")),
  ),
  /** The port of the panel, if it is not the usual one. */
  port: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65_535 }))),
  /** Whether its certificate must be valid. */
  verified: Schema.Boolean,
  /** Empty if the secret is a key that lets wsctl in by itself, where the panel has such keys. */
  username: OptionalLine,
  nameservers: Nameservers,
  /** How many services it takes; no limit without a number. */
  maxAccounts: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))),
  /** Whether nothing new is set up there. */
  disabled: Schema.Boolean,
  /** Products choose among the servers of a group by its name. */
  groupName: OptionalLine,
  /** The data centre where it stands, for staff. */
  location: OptionalLine,
  /** What it costs a month, in the currency of the operator, to be set against what its services bring. */
  monthlyCost: Schema.NullOr(Price),
  /** By which customers know it on the page with the state of the network. Without one it is not there. */
  publicName: OptionalLine,
  /** What is asked every minute whether it answers. */
  checks: Schema.UniqueArray(ServerCheck),
  /** Where the server tells how it is. */
  statusUrl: Schema.NullOr(WebAddress),
};

/**
 * How the servers of a group take new services: the emptiest first, by the
 * share of its limit if all of them have one and else by their number of
 * services, or one after the other in the order in which they were added.
 */
export const Filling = Schema.Literals(["emptiest", "inTurn"]);
export type Filling = typeof Filling.Type;

export const ServerGroup = Schema.Struct({ name: Line, filling: Filling });
export type ServerGroup = typeof ServerGroup.Type;
/** What a server tells about itself. */
export const Vitals = Schema.Struct({
  /** The average over the last minute of how many programs wanted to work at once. */
  load: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  startedAt: Schema.DateTimeUtc,
});
export type Vitals = typeof Vitals.Type;

/** How a server is, as far as that is known. */
export const ServerHealth = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      check: ServerCheck,
      isAnswering: Schema.Boolean,
      /** When that began. */
      since: Schema.DateTimeUtc,
    }),
  ),
  vitals: Schema.NullOr(Vitals),
});
export type ServerHealth = typeof ServerHealth.Type;

const entering = {
  module: PanelName,
  /** The password or the API token of the user, or a secret key. */
  secret: Secret,
  /** The certificate that staff trust, where its validity is not checked. */
  fingerprint: Schema.optionalKey(Schema.NullOr(Fingerprint)),
};

/** The panel of a server stays the same, as its accounts are known by the name they have there. */
export const ServerInput = Schema.Struct({ ...server, ...entering });
export type ServerInput = typeof ServerInput.Type;

/** Where a server is and how wsctl gets in, which can be tried before the server is added. */
export const ServerAccess = Schema.Struct({
  ...Struct.pick(server, ["hostname", "port", "verified", "username"]),
  ...entering,
});
export type ServerAccess = typeof ServerAccess.Type;

/** What is tried, one after the other: whether the name leads somewhere, who answers there, and whether they let wsctl in. */
export const TrialStep = Schema.Literals(["resolve", "connect", "certificate", "enter"]);
export type TrialStep = typeof TrialStep.Type;

/** The certificate that a server shows. */
export const ShownCertificate = Schema.Struct({
  /** Who issued it. A certificate that a server signed itself names the server here. */
  issuer: Schema.String,
  validFrom: Schema.DateTimeUtc,
  validUntil: Schema.DateTimeUtc,
  fingerprint: Fingerprint,
  /** Why it is not valid for the host name, as the TLS library says it. Nothing if it is. */
  problem: Schema.NullOr(Schema.String),
});
export type ShownCertificate = typeof ShownCertificate.Type;

/** How far a connection to a server came. What was not reached any more is nothing. */
export const ServerTrial = Schema.Struct({
  /** Where the host name leads. */
  address: Schema.NullOr(Schema.String),
  /** The port that was tried, which is the usual one of the panel if none was named. */
  port: Schema.Int,
  /** How long it took until the connection stood, in milliseconds. */
  took: Schema.NullOr(Schema.Int),
  certificate: Schema.NullOr(ShownCertificate),
  /** The step at which it ended, and why. Nothing if the panel lets wsctl in. */
  trouble: Schema.NullOr(Schema.Struct({ step: TrialStep, detail: Schema.String })),
});
export type ServerTrial = typeof ServerTrial.Type;

export const ServerEdit = Schema.Struct({
  ...server,
  /** Left out if it shall stay. */
  secret: Schema.optionalKey(Secret),
});
export type ServerEdit = typeof ServerEdit.Type;

export const ServerView = Schema.Struct({
  ...server,
  id: ServerId,
  module: PanelName,
  /** How many services it has, with those that are still to be set up. */
  accounts: Schema.Int,
  /** The certificate that staff trust, where its validity is not checked. */
  fingerprint: Schema.NullOr(Fingerprint),
  ...ServerHealth.fields,
});
export type ServerView = typeof ServerView.Type;

/** Why wsctl does not get into the panel of a server, in the words of the panel. */
export const ServerTrouble = Schema.Struct({
  /** Whether nobody answered, or somebody did who does not let wsctl in. */
  reason: Schema.Literals(["Unreachable", "Refused"]),
  detail: Schema.String,
  /** The certificate that it showed, if that is not the one that staff trust. */
  certificate: Schema.NullOr(Fingerprint),
});
export type ServerTrouble = typeof ServerTrouble.Type;

/** Whether wsctl gets into the panel of a server at the moment. */
export const ServerConnection = Schema.Struct({ trouble: Schema.NullOr(ServerTrouble) });
export type ServerConnection = typeof ServerConnection.Type;
