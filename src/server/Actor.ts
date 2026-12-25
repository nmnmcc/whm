/** What an operation and the log need to know of who acts. */
import { Effect, Option } from "effect";

import { Actor, ActorKind } from "#domain/Actor";
import type { AdminId, ContactId } from "#domain/Ids";
import { Person } from "#domain/Person";

export { Actor, ActorKind } from "#domain/Actor";

export const system: ActorKind = { _tag: "System" };

/** An administrator who acts by themselves. What they have ordered before happens without them, and from no address. */
export const inPerson = (id: AdminId, ip = "") =>
  ({ _tag: "Admin", id, ip, program: null, looksAsId: null }) satisfies ActorKind;

/** The administrator who acts, if one does. */
export const adminId = (actor: ActorKind): Option.Option<AdminId> =>
  actor._tag === "Admin" ? Option.some(actor.id) : Option.none();

/** The same for what is kept of who did something. */
export const actingAdmin = Effect.map(Actor, (actor) => Option.getOrNull(adminId(actor)));

/** The contact as whom someone acts, unless they are the owner of the account or staff. */
export const contactId = (actor: ActorKind): ContactId | null => (actor._tag === "User" ? actor.contactId : null);

/** Has the log name those who prove who they are as the ones who acted, though they were strangers when they came. */
export const asThemselves = (person: Person, ip: string) =>
  Effect.provideService(
    Actor,
    Person.match(person, {
      Admin: ({ id }): ActorKind => inPerson(id, ip),
      User: ({ id }): ActorKind => ({ _tag: "User", id, contactId: null, ip }),
    }),
  );

/** The columns of the audit log that say who acted. */
export const columns = (actor: ActorKind) =>
  ActorKind.match(actor, {
    System: () => ({ actor: "system", ip: "" }) as const,
    Admin: ({ id, ip, program }) => ({ actor: "admin", actorId: id, ip, program: program?.name ?? null }) as const,
    User: ({ id, ip }) => ({ actor: "customer", actorId: id, ip }) as const,
    Guest: ({ ip }) => ({ actor: "system", ip }) as const,
    Gateway: () => ({ actor: "gateway", ip: "" }) as const,
    Mail: () => ({ actor: "mail", ip: "" }) as const,
  });
