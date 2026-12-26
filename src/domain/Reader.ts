/** Who reads what somebody of the staff has written or kept: they alone, those with a role, or everyone. */
import { Schema } from "effect";

import { RoleId } from "./Ids.ts";

export const Reader = Schema.TaggedUnion({ Self: {}, Role: { roleId: RoleId }, Everyone: {} });
export type Reader = typeof Reader.Type;

export const ReaderKind = Schema.Literals(["Self", "Role", "Everyone"]);
export type ReaderKind = typeof ReaderKind.Type;

/** A role that something can be for. */
export const RoleName = Schema.Struct({ id: RoleId, name: Schema.String });
export type RoleName = typeof RoleName.Type;
