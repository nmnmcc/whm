/** What an operation and the log need to know of who acts. */
import { Option } from "effect";

import { ActorKind } from "#domain/Actor";
import type { AdminId } from "#domain/Ids";

export { Actor, ActorKind } from "#domain/Actor";

export const system: ActorKind = { _tag: "System" };

/** The administrator who acts, if one does. */
export const adminId = (actor: ActorKind): Option.Option<AdminId> =>
  actor._tag === "Admin" ? Option.some(actor.id) : Option.none();

/** The columns of the audit log that say who acted. */
export const columns = (actor: ActorKind) =>
  ActorKind.match(actor, {
    System: () => ({ actor: "system", ip: "" }) as const,
    Admin: ({ id, ip }) => ({ actor: "admin", actorId: id, ip }) as const,
    Customer: ({ id, contactId, ip }) => ({ actor: "customer", actorId: id, contactId, ip }) as const,
    Guest: ({ ip }) => ({ actor: "system", ip }) as const,
    Gateway: () => ({ actor: "gateway", ip: "" }) as const,
    Mail: () => ({ actor: "mail", ip: "" }) as const,
  });
