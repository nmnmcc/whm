/** What members ask for who may not do something in an account, and what they may do for a while once somebody lets them. */
import { eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe } from "effect";

import { contactName } from "#domain/Accounts";
import {
  type AnsweredRequest,
  completed,
  currentOf,
  isOfWebsites,
  openOf,
  type OwnRights,
  type PermissionGrant,
  type PermissionRequest,
} from "#domain/ContactRights";
import type { ContactId } from "#domain/Ids";
import type { PermissionTime } from "#domain/Vocabulary";

import * as Contacts from "./Contacts.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { requireProvenActor } from "./Logins.ts";
import { Account, asked, auditAccount, known, Office } from "./Operation.ts";

const { contacts } = tables;

/** How long each of them lasts, unless it does not end. */
const spans: Readonly<Record<Exclude<PermissionTime, "always">, Duration.Duration>> = {
  day: Duration.hours(24),
  week: Duration.days(7),
  month: Duration.days(30),
};

/** What somebody who is in the account may do there, and whom they ask for more. */
export const own = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  const { name } = yield* known(
    read.query.users.findFirst({ where: { id: customer.ownerId }, columns: { name: true } }),
  );
  const contact = yield* Contacts.acting;
  return {
    owner: name,
    rights: contact?.rights ?? null,
    grants: currentOf(contact?.grants ?? [], now),
    request: openOf(contact?.request ?? null, now),
  } satisfies OwnRights;
}).pipe(Effect.withSpan("PermissionRequests.own"));

/** Each request is a mail to the owner. */
const asking: Limits.Limit = { limit: 5, window: "1 day" };

/** Asks the owner of the account to let whoever acts do more there. What waits already is asked for with it, for the same time. */
export const ask = Effect.fn("PermissionRequests.ask")(function* ({
  note,
  permissions: wanted,
  time,
}: PermissionRequest) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now: askedAt } = yield* Office;
  const contact = yield* asked(Effect.map(Contacts.acting, (member) => member ?? undefined));
  const isWithinWebsite = (contact.rights?.website ?? null) === null || Array.every(wanted, isOfWebsites);
  if (!isWithinWebsite) return yield* refuse("permission_beyond_website");
  yield* Limits.allow(["permissions", contact.id], asking);
  const permissions = completed([...(openOf(contact.request, askedAt)?.permissions ?? []), ...wanted]);
  yield* writer
    .update(contacts)
    .set({ request: { permissions, time, note, askedAt } })
    .where(eq(contacts.id, contact.id));
  const name = contactName(contact);
  yield* auditAccount({ _tag: "PermissionsRequested", name, permissions });
  return yield* Effect.asVoid(
    mail(
      { _tag: "Person", person: { _tag: "User", id: customer.ownerId } },
      { _tag: "PermissionsRequested", customerId: customer.id, contactId: contact.id, name, permissions, time, note },
    ),
  );
});

/**
 * A member with the request that somebody has seen and can answer, and who gets the mail about it. If the member has
 * asked for something else since, there is no such request any more: nobody allows what they have not seen.
 */
const waiting = Effect.fnUntraced(function* (id: ContactId, { askedAt }: AnsweredRequest) {
  const { now } = yield* Office;
  const contact = yield* Contacts.managed(id);
  const open = openOf(contact.request, now);
  const request = yield* asked(
    Effect.succeed(open !== null && DateTime.Equivalence(open.askedAt, askedAt) ? open : undefined),
  );
  const userId = yield* asked(Effect.succeed(contact.userId ?? undefined));
  return { contact, request, recipient: { _tag: "Person", person: { _tag: "User", id: userId } } as const };
});

/** These besides those that somebody has. Of two that are the same, the one counts that ends later. */
const joined = (before: ReadonlyArray<PermissionGrant>, more: ReadonlyArray<PermissionGrant>) =>
  Array.reduce(more, before, (grants, grant) =>
    pipe(
      Array.findFirst(grants, ({ permission }) => permission === grant.permission),
      Option.match({
        onNone: () => [...grants, grant],
        onSome: (same) => [
          ...Array.filter(grants, (each) => each !== same),
          { ...grant, until: DateTime.max(same.until, grant.until) },
        ],
      }),
    ),
  );

/** Lets a member do what they have asked for, for as long as they have asked. */
export const grant = Effect.fn("PermissionRequests.grant")(function* (id: ContactId, seen: AnsweredRequest) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  const { contact, recipient, request } = yield* waiting(id, seen);
  const { permissions, time } = request;
  const rights = yield* Contacts.extended(contact, permissions);
  const until = time === "always" ? null : DateTime.addDuration(now, spans[time]);
  const current = currentOf(contact.grants, now);
  const given =
    until === null
      ? { rights, grants: Array.filter(current, ({ permission }) => !Array.contains(permissions, permission)) }
      : {
          grants: joined(
            current,
            Array.map(permissions, (permission) => ({ permission, until })),
          ),
        };
  yield* writer
    .update(contacts)
    .set({ ...given, request: null })
    .where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "PermissionsGranted", name: contactName(contact), permissions, until });
  yield* mail(recipient, { _tag: "PermissionsGranted", customerId: customer.id, permissions, until });
});

/** Leaves it at what a member may do already. */
export const decline = Effect.fn("PermissionRequests.decline")(function* (id: ContactId, seen: AnsweredRequest) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { contact, recipient, request } = yield* waiting(id, seen);
  yield* writer.update(contacts).set({ request: null }).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "PermissionsDeclined", name: contactName(contact) });
  yield* mail(recipient, {
    _tag: "PermissionsDeclined",
    customerId: customer.id,
    permissions: request.permissions,
  });
});

/** Ends what a member may do for a while. */
export const end = Effect.fn("PermissionRequests.end")(function* (id: ContactId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const contact = yield* Contacts.managed(id);
  yield* asked(Effect.succeed(Array.isReadonlyArrayEmpty(currentOf(contact.grants, now)) ? undefined : contact));
  yield* writer.update(contacts).set({ grants: [] }).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "PermissionsEnded", name: contactName(contact) });
});
