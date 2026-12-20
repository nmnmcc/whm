/** Who does something. The log names them. */
import { Context, Schema } from "effect";

import { AdminId, ContactId, UserId } from "./Ids.ts";

const Address = Schema.String;

export const ActorKind = Schema.TaggedUnion({
  /** whm itself, such as in its daily work. */
  System: {},
  Admin: { id: AdminId, ip: Address },
  /** Someone who signs in, and the contact as whom they are in an account that is not their own. */
  User: { id: UserId, contactId: Schema.NullOr(ContactId), ip: Address },
  /** Someone who is not signed in. */
  Guest: { ip: Address },
  Gateway: { name: Schema.String },
  Mail: {},
});
export type ActorKind = typeof ActorKind.Type;

export class Actor extends Context.Service<Actor, ActorKind>()("whm/Actor") {}
