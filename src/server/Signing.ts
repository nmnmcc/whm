/**
 * Has the registry know the keys with which the name servers of a domain sign
 * (DNSSEC). Whoever checks signatures finds nothing any more below a domain
 * whose registry has another key than its name servers. So the registry only
 * gets keys that they were seen to sign with, and a domain that is signed is
 * only led to others that sign with one of the same keys.
 */
import { Array, Effect, Equal, Option, Predicate, Struct } from "effect";

import type { Delegation } from "#domain/Domains";
import type { SigningKey, Signing, SigningInput } from "#domain/Signing";
import type { HostName } from "#domain/Text";

import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { NameServers } from "./modules/NameServers.ts";
import type { Registrar } from "./modules/Registrar.ts";
import { allow, consult, offered, perform, type Subject } from "./Registrars.ts";

/** Each look asks the registrar and every name server of the domain. */
const looks: Limits.Limit = { limit: 60, window: "1 hour" };

const isAmong = (keys: ReadonlyArray<SigningKey>) => (key: SigningKey) =>
  Array.some(keys, (other) => Equal.equals(other, key));

/** The keys that the registry has of a domain, and those that its name servers sign with. */
export const signing = Effect.fn("Signing.signing")(function* (subject: Subject) {
  yield* Limits.allow(["signing", subject.id], looks);
  const { name, nameservers, registered } = yield* consult(subject, "get signing", allow("sign"), (registrar, domain) =>
    Effect.all(
      {
        name: Effect.succeed(domain.name),
        nameservers: Effect.map(registrar.find(domain.name), Struct.get("nameservers")),
        registered: Effect.flatMap(offered(registrar.signing), ({ list }) => list(domain.name)),
      },
      { concurrency: "unbounded" },
    ),
  );
  const published = yield* NameServers.use(({ keysOf }) => keysOf(nameservers, name));
  return { registered, published: Option.getOrNull(published) } satisfies Signing;
});

/** Has the registry know these keys and no others. */
export const sign = (subject: Subject, { keys }: SigningInput) =>
  perform(subject, {
    name: "sign",
    begin: ({ name }) => Effect.map(NameServers, ({ keysOf }) => ({ name, keysOf })),
    ask: (registrar, { keysOf, name }) =>
      Effect.gen(function* () {
        const { add, list, remove } = yield* offered(registrar.signing);
        const { nameservers } = yield* registrar.find(name);
        const published = Option.getOrElse(yield* keysOf(nameservers, name), () => Array.empty<SigningKey>());
        if (!Array.every(keys, isAmong(published))) return yield* refuse("domain_key_unseen");
        const registered = yield* list(name);
        // There is never a moment without any of them.
        yield* Effect.forEach(Array.filter(keys, Predicate.not(isAmong(registered))), (key) => add(name, key));
        const others = Array.filter(registered, Predicate.not(isAmong(keys)));
        return yield* Effect.forEach(others, (key) => remove(name, key), { discard: true });
      }),
    record: () => Effect.void,
  });

/** Has the registry forget every key of a domain. Its answers are no longer checked then. */
export const unsign = (subject: Subject) =>
  perform(subject, {
    name: "unsign",
    begin: ({ name }) => Effect.succeed(name),
    ask: (registrar, name) =>
      Effect.gen(function* () {
        const { list, remove } = yield* offered(registrar.signing);
        yield* Effect.forEach(yield* list(name), (key) => remove(name, key));
      }),
    record: () => Effect.void,
  });

/** Refuses to lead a domain to name servers that do not sign with any of the keys that its registry has. */
export const staysSigned = Effect.fn("Signing.staysSigned")(function* (
  { signing: extra }: Pick<Registrar, "signing">,
  { keysOf }: NameServers["Service"],
  name: HostName,
  nameservers: Delegation | null,
) {
  if (Predicate.isUndefined(extra)) return undefined;
  // Where the registry of an extension knows no keys, some registrars have nothing but an error to say.
  const registered = yield* Effect.orElseSucceed(extra.list(name), () => Array.empty<SigningKey>());
  if (Array.isReadonlyArrayEmpty(registered)) return undefined;
  const published = Option.getOrElse(yield* keysOf(nameservers ?? [], name), () => Array.empty<SigningKey>());
  return Array.some(published, isAmong(registered)) ? undefined : yield* refuse("domain_signed");
});
