/** Who does something. The log names them. */
import { Context, Schema } from "effect";

import { AdminId, ContactId, CustomerId } from "./Ids.ts";

const Address = Schema.String;

export const ActorKind = Schema.TaggedUnion({
  /** wsctl itself, such as in its daily work. */
  System: {},
  Admin: { id: AdminId, ip: Address },
  /** The owner of an account, or the contact who acts for them. */
  Customer: { id: CustomerId, contactId: Schema.NullOr(ContactId), ip: Address },
  /** Someone who is not signed in. */
  Guest: { ip: Address },
  Gateway: { name: Schema.String },
  Mail: {},
});
export type ActorKind = typeof ActorKind.Type;

export class Actor extends Context.Service<Actor, ActorKind>()("wsctl/Actor") {}
