/** The servers on which services are set up, as staff edit them. */
import { Result, Schema, SchemaIssue } from "effect";
import { NetAddress } from "effect/net";

import { Nameservers } from "./Cart.ts";
import { ServerId } from "./Ids.ts";
import { hasSecretKeys, PanelName, Secret } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { HostName, Line, OptionalLine } from "./Text.ts";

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
  /** Empty if the secret is a key that lets wsctl in by itself. */
  username: OptionalLine,
  nameservers: Nameservers,
  /** How many services it takes; no limit without a number. */
  maxAccounts: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))),
  /** Whether nothing new is set up there. */
  disabled: Schema.Boolean,
  /** Products choose among the servers of a group by its name. */
  groupName: OptionalLine,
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

/** Wherever there are no such keys, a secret has to have a user. */
export const hasUser = Schema.makeFilter(
  ({ module, username }: { readonly module: PanelName; readonly username: string }) =>
    username !== "" || hasSecretKeys(module) || { path: ["username"], issue: new SchemaIssue.MissingKey(undefined) },
  { expected: "a user name", problem: { _tag: "Missing" } },
);

/** The panel of a server stays the same, as its accounts are known by the name they have there. */
export const ServerInput = Schema.Struct({
  ...server,
  module: PanelName,
  /** The password or the API token of the user, or a secret key. */
  secret: Secret,
}).check(hasUser);
export type ServerInput = typeof ServerInput.Type;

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
});
export type ServerView = typeof ServerView.Type;

/** Why wsctl does not get into the panel of a server, in the words of the panel. */
export const ServerTrouble = Schema.Struct({
  /** Whether nobody answered, or somebody did who does not let wsctl in. */
  reason: Schema.Literals(["Unreachable", "Refused"]),
  detail: Schema.String,
});
export type ServerTrouble = typeof ServerTrouble.Type;

/** Whether wsctl gets into the panel of a server at the moment. */
export const ServerConnection = Schema.Struct({ trouble: Schema.NullOr(ServerTrouble) });
export type ServerConnection = typeof ServerConnection.Type;
