/** Who does something. The log names them. */
import { Context, Schema } from "effect";

import { AdminId, ApiKeyId, ContactId, ErrandId, RoleId, UserId } from "./Ids.ts";
import { Permission } from "./Permission.ts";

const Address = Schema.String;

export const ActorKind = Schema.TaggedUnion({
  /** wsctl itself, such as in its daily work. */
  System: {},
  Admin: {
    id: AdminId,
    ip: Address,
    /** The program with an API key that acts for them, and what it may do at most. */
    program: Schema.NullOr(
      Schema.Struct({ keyId: ApiKeyId, name: Schema.String, permissions: Schema.Array(Permission) }),
    ),
    /** The role as which they look, if it is another than their own. */
    looksAsId: Schema.NullOr(RoleId),
    /** What they are in the account of a customer for, the member as whom they see it, and whether they only look. */
    errand: Schema.NullOr(
      Schema.Struct({ id: ErrandId, contactId: Schema.NullOr(ContactId), mayChange: Schema.Boolean }),
    ),
  },
  /** Someone who signs in, and the contact as whom they are in an account that is not their own. */
  User: { id: UserId, contactId: Schema.NullOr(ContactId), ip: Address },
  /** Someone who is not signed in. */
  Guest: { ip: Address },
  Gateway: { name: Schema.String },
  Mail: {},
});
export type ActorKind = typeof ActorKind.Type;

export class Actor extends Context.Service<Actor, ActorKind>()("wsctl/Actor") {}
