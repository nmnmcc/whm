/** Who performs an operation. The audit log names them. */
import { Context, Option, Schema } from "effect";

import { AdminId, ContactId, CustomerId } from "#domain/Ids";

const Address = Schema.String;

export const ActorKind = Schema.TaggedUnion({
  /** whm itself, such as in its daily work. */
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

export class Actor extends Context.Service<Actor, ActorKind>()("whm/server/Actor") {}

export const system: ActorKind = { _tag: "System" };

/** The administrator who acts, if one does. */
export const adminId = (actor: ActorKind): Option.Option<AdminId> =>
  actor._tag === "Admin" ? Option.some(actor.id) : Option.none();

/** The columns of the audit log that say who acted. */
export const columns = (actor: ActorKind) =>
  ActorKind.match(actor, {
    System: () => ({ actor: "system", actorId: null, ip: "" }) as const,
    Admin: ({ id, ip }) => ({ actor: "admin", actorId: id, ip }) as const,
    Customer: ({ id, ip }) => ({ actor: "customer", actorId: id, ip }) as const,
    Guest: ({ ip }) => ({ actor: "system", actorId: null, ip }) as const,
    Gateway: () => ({ actor: "gateway", actorId: null, ip: "" }) as const,
    Mail: () => ({ actor: "mail", actorId: null, ip: "" }) as const,
  });
