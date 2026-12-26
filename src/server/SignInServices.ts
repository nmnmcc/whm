/** Who signs in with an account at another service, with what else they get in, and offering that service to them or not. */
import { aliasedTable, and, count, desc, eq, exists, lt, ne, not, type SQL, sql } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { ProviderEnding, ProviderPeopleFilter, ProviderPerson } from "#domain/Identities";
import type { IdentityProviderId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { asked, audit, first } from "./Operation.ts";

const { identities, identityProviders, passkeys, users } = tables;

/** What people have set up besides their account at a service. One that is not offered lets nobody in. */
const besides = (id: IdentityProviderId) =>
  Database.useSync(({ read }) => {
    const others = aliasedTable(identities, "others");
    const known = <A>(fact: SQL<A>) => sql<boolean>`${fact}`;
    return {
      password: known(sql`${users.passwordHash} is not null`),
      passkey: known(
        exists(
          read
            .select({ id: passkeys.id })
            .from(passkeys)
            .where(and(eq(passkeys.userId, users.id), passkeys.isVerified)),
        ),
      ),
      service: known(
        exists(
          read
            .select({ id: others.providerId })
            .from(others)
            .innerJoin(identityProviders, and(eq(identityProviders.id, others.providerId), identityProviders.enabled))
            .where(and(eq(others.userId, users.id), ne(others.providerId, id))),
        ),
      ),
    };
  });

const isAlone = ({ passkey, password, service }: Effect.Success<ReturnType<typeof besides>>) =>
  not(sql`(${password} or ${passkey} or ${service})`);

/** How many have set up nothing else with which they sign in. */
export const alone = Effect.fn("SignInServices.alone")(function* (id: IdentityProviderId) {
  const { read } = yield* Database;
  const [found] = yield* read
    .select({ people: count() })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.userId))
    .where(and(eq(identities.providerId, id), isAlone(yield* besides(id))));
  return found?.people ?? 0;
});

/** The people who have connected an account at a service, the newest first. */
export const people = Effect.fn("SignInServices.people")(function* (
  id: IdentityProviderId,
  { before, only }: ProviderPeopleFilter,
) {
  const { read } = yield* Database;
  yield* asked(read.query.identityProviders.findFirst({ where: { id }, columns: { id: true } }));
  const ways = yield* besides(id);
  const found = yield* read
    .select({
      ...ways,
      id: users.id,
      name: users.name,
      email: identities.email,
      connectedAt: identities.createdAt,
      lastUsedAt: identities.lastUsedAt,
      mail: users.mailCodes,
    })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.userId))
    .where(
      and(
        eq(identities.providerId, id),
        before === undefined ? undefined : lt(users.id, before),
        only === undefined ? undefined : isAlone(ways),
      ),
    )
    .orderBy(desc(users.id))
    .limit(size + 1);
  return pageOf(
    Array.map(found, ({ mail: hasCodes, passkey, password, service, ...person }): ProviderPerson => {
      const hasOther = password || passkey || service;
      return {
        ...person,
        others: [
          ...(password ? (["password"] as const) : []),
          ...(passkey ? (["passkey"] as const) : []),
          ...(service ? (["service"] as const) : []),
          // Whoever has nothing else gets in with a code, whatever they chose.
          ...(hasCodes || !hasOther ? (["mail"] as const) : []),
        ],
      };
    }),
  );
});

/** Notes whether a service is offered. Answers what it is called, or nothing if that was so already. */
const switched = Effect.fnUntraced(function* (id: IdentityProviderId, on: boolean) {
  const writer = yield* Writer;
  const { enabled, name } = yield* asked(
    first(writer.select().from(identityProviders).where(eq(identityProviders.id, id)).for("update")),
  );
  if (enabled === on) return null;
  yield* writer.update(identityProviders).set({ enabled: on }).where(eq(identityProviders.id, id));
  yield* audit({ _tag: "SignInServiceSwitched", service: name, on });
  return name;
});

/** Offers a service again. */
export const offer = Effect.fn("SignInServices.offer")((id: IdentityProviderId) => Effect.asVoid(switched(id, true)));

/** Does not offer a service any more, and tells those who have nothing else how they get in from then on. */
export const withdraw = Effect.fn("SignInServices.withdraw")(function* (
  id: IdentityProviderId,
  { tells }: ProviderEnding,
) {
  const service = yield* switched(id, false);
  if (service === null || !tells) return;
  const { read } = yield* Database;
  const found = yield* read
    .select({ id: users.id })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.userId))
    .where(and(eq(identities.providerId, id), isAlone(yield* besides(id))));
  yield* Effect.forEach(
    found,
    (person) =>
      mail({ _tag: "Person", person: { _tag: "User", id: person.id } }, { _tag: "SignInServiceOff", service }),
    { discard: true },
  );
});
