/** The servers on which services are set up, as staff edit them. */
import { Result, Schema } from "effect";
import { NetAddress } from "effect/net";

import { Nameservers } from "./Cart.ts";
import { ServerId } from "./Ids.ts";
import { PanelName, Secret } from "./Modules.ts";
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
  username: Line,
  nameservers: Nameservers,
  /** How many services it takes; no limit without a number. */
  maxAccounts: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))),
  /** Whether nothing new is set up there. */
  disabled: Schema.Boolean,
  /** Products choose among the servers of a group by its name. */
  groupName: OptionalLine,
};

/** The panel of a server stays the same, as its accounts are known by the name they have there. */
export const ServerInput = Schema.Struct({
  ...server,
  module: PanelName,
  /** The password or the API token of the user. */
  secret: Secret,
});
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
