/** The servers on which services are set up, as staff edit them. */
import { Result, Schema, Struct } from "effect";
import { NetAddress } from "effect/net";

import { Nameservers } from "./Cart.ts";
import { CustomerId, ProductId, ServerId, ServiceId } from "./Ids.ts";
import { PanelName, Secret } from "./Modules.ts";
import { Money } from "./Money.ts";
import { OwnAmount } from "./OwnAmount.ts";
import { expects } from "./Problem.ts";
import { HostName, Line, OptionalLine, WebAddress } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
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
  /** What it costs a month, in the default currency, to be set against what its services bring. */
  monthlyCost: Schema.NullOr(OwnAmount),
  /**
   * By which customers know it: on the page with the state of the network, where it is missing without one, and on the
   * pages of their machines, of which they do not learn the host name or the address of what they run on.
   */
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

const Megabytes = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

/** How much of the storage of a server is taken, in megabytes. */
export const Storage = Schema.Struct({ used: Megabytes, size: Megabytes });
export type Storage = typeof Storage.Type;

/** What a server tells about itself, as customers may see it. */
const PublicVitals = Schema.Struct({
  /** The average over the last minute of how many programs wanted to work at once. */
  load: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  startedAt: Schema.DateTimeUtc,
});

/** All that a server tells about itself. */
export const Vitals = Schema.Struct({
  ...PublicVitals.fields,
  /** Nothing if it does not tell that. */
  storage: Schema.NullOr(Storage),
});
export type Vitals = typeof Vitals.Type;

/** How a server is, as far as that is known, for whoever may see the state of the network. */
export const ServerHealth = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      check: ServerCheck,
      isAnswering: Schema.Boolean,
      /** When that began. */
      since: Schema.DateTimeUtc,
    }),
  ),
  vitals: Schema.NullOr(PublicVitals),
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

/** All else that is said of a server, once it is known that it can be reached. */
export const ServerPlace = Schema.Struct(Struct.omit(server, ["hostname", "port", "verified", "username"]));
export type ServerPlace = typeof ServerPlace.Type;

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
  /** The name servers of the panel, if it tells them. */
  nameservers: Nameservers,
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

/** What the nightly look at the accounts of a server found. */
export const AccountCheck = Schema.Struct({
  at: Schema.DateTimeUtc,
  accounts: Schema.Int,
  /** How many differences there were, with accounts and services that only one side has. */
  differences: Schema.Int,
});
export type AccountCheck = typeof AccountCheck.Type;

export const ServerView = Schema.Struct({
  ...server,
  id: ServerId,
  module: PanelName,
  /** How many services it has, with those that are still to be set up. */
  accounts: Schema.Int,
  /** How many of them are suspended, and how many still to be set up. */
  suspended: Schema.Int,
  pending: Schema.Int,
  /** The certificate that staff trust, where its validity is not checked. */
  fingerprint: Schema.NullOr(Fingerprint),
  answers: ServerHealth.fields.answers,
  vitals: Schema.NullOr(Vitals),
  /** What the last comparison of its accounts with the services here found, if there was one. */
  comparison: Schema.NullOr(AccountCheck),
});
export type ServerView = typeof ServerView.Type;

const services = {
  /** Those that are set up and not suspended. */
  running: Schema.Int,
  suspended: Schema.Int,
  /** Those that are still to be set up. */
  pending: Schema.Int,
};

/** The services on a server, and what they bring in within a month. An add-on counts where its service is. */
export const ServerServices = Schema.Struct({
  /** By what they are of, the most frequent first. */
  products: Schema.Array(
    Schema.Struct({
      /** Nothing for what staff have written themselves. */
      id: Schema.NullOr(ProductId),
      name: TranslatedLine,
      ...services,
      income: Money,
    }),
  ),
  income: Money,
});
export type ServerServices = typeof ServerServices.Type;

/** A service, and how much of the storage it takes. */
export const StorageUse = Schema.Struct({
  id: ServiceId,
  domain: Schema.NullOr(HostName),
  product: TranslatedLine,
  customer: Schema.Struct({ id: CustomerId, name: Schema.String }),
  /** In megabytes, when its panel was asked last. */
  used: Schema.Int,
  /** What its panel allows, or nothing if there is no limit. */
  limit: Schema.NullOr(Schema.Int),
});
export type StorageUse = typeof StorageUse.Type;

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
