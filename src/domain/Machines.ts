/** What a machine of a customer does at the moment, as its panel tells it. */
import { Schema } from "effect";

import { HostName } from "./Text.ts";

/** An address of a machine on the internet. */
export const MachineAddress = Schema.Struct({
  /** An address of IPv4 or IPv6, or the network of IPv6 that belongs to the machine, such as `2001:db8::/64`. */
  address: Schema.String,
  /** The name to which it leads back. Nothing if the panel does not tell. */
  reverse: Schema.NullOr(HostName),
});
export type MachineAddress = typeof MachineAddress.Type;

const Megabytes = Schema.Finite;

/** What is `null` is not told by the panel, or not while the machine is off. */
export const MachineState = Schema.Struct({
  /** Whether it is on. */
  isRunning: Schema.Boolean,
  /** How many processors it has. */
  cores: Schema.NullOr(Schema.Finite),
  /** How much of all its processors is in use: 0 is nothing, and 1 is everything. */
  load: Schema.NullOr(Schema.Finite),
  memoryMegabytes: Schema.NullOr(Megabytes),
  memoryLimit: Schema.NullOr(Megabytes),
  diskMegabytes: Schema.NullOr(Megabytes),
  diskLimit: Schema.NullOr(Megabytes),
  /** Those of IPv4 before the others. */
  addresses: Schema.Array(MachineAddress),
});
export type MachineState = typeof MachineState.Type;

/** What a machine did when its panel was asked last. */
export const MachineRead = Schema.Struct({ readAt: Schema.DateTimeUtc, ...MachineState.fields });
export type MachineRead = typeof MachineRead.Type;
