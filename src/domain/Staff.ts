/** The administrators, what they may do, and the keys of the programs that act for them. */
import { pipe, Result, Schema, SchemaTransformation } from "effect";
import { IpInterface, IpNetwork } from "effect/net";

import { AdminId, ApiKeyId, DepartmentId, RoleId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { expects } from "./Problem.ts";
import { Email, Line, Notes, ZoneName } from "./Text.ts";
import { AfterAnswer, Permission, StaffNotice } from "./Vocabulary.ts";

export const RoleInput = Schema.Struct({ name: Line, permissions: Schema.Array(Permission) });
export type RoleInput = typeof RoleInput.Type;

export const RoleView = Schema.Struct({ ...RoleInput.fields, id: RoleId });

/** What administrators say about themselves. */
export const StaffProfile = Schema.Struct({
  name: Line,
  language: Language,
  timeZone: Schema.NullOr(ZoneName),
  /** What they want mails about. */
  notices: Schema.Array(StaffNotice),
});
export type StaffProfile = typeof StaffProfile.Type;

/** The same with how they work on tickets. */
export const OwnProfile = Schema.Struct({
  ...StaffProfile.fields,
  /** What stands below each of their answers. */
  signature: Notes,
  afterAnswer: AfterAnswer,
});
export type OwnProfile = typeof OwnProfile.Type;

/** An account for a colleague, who gets a link to choose a password. */
export const AdminInput = Schema.Struct({
  ...StaffProfile.fields,
  email: Email,
  roleId: RoleId,
  departments: Schema.Array(DepartmentId),
  disabled: Schema.Boolean,
});
export type AdminInput = typeof AdminInput.Type;

export const AdminView = Schema.Struct({
  ...AdminInput.fields,
  id: AdminId,
  role: Schema.String,
  hasPassword: Schema.Boolean,
  hasTotp: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});

const networkOf = (text: string) =>
  pipe(
    IpInterface.fromString(text, { prefix: "optional" }),
    Result.flatMap(({ address, prefixLength }) => IpNetwork.fromAddress(address, prefixLength)),
  );

/** A network of the internet. An address alone is one that has nothing else in it. */
const Network = Schema.String.check(
  Schema.makeFilter((text) => Result.isSuccess(networkOf(text)), expects("network")),
).pipe(
  Schema.decodeTo(
    Schema.IpNetwork,
    SchemaTransformation.transform({
      decode: (text) => Result.getOrThrow(networkOf(text)),
      encode: IpNetwork.format,
    }),
  ),
);

export const ApiKeyInput = Schema.Struct({
  description: Line,
  /** Where the key may be used from; without any from everywhere. */
  networks: Schema.Array(Network).check(Schema.isMaxLength(50)),
});
export type ApiKeyInput = typeof ApiKeyInput.Type;

/** A new key, which is told only once. */
export const ApiKeySecret = Schema.Struct({ id: ApiKeyId, key: Schema.Redacted(Schema.String) });

export const ApiKeyView = Schema.Struct({
  ...ApiKeyInput.fields,
  id: ApiKeyId,
  admin: Schema.Struct({ id: AdminId, name: Schema.String }),
  createdAt: Schema.DateTimeUtc,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
});
