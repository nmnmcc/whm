/** Turns away those who want to make an account with an address at a domain that the operator does not want. */
import { asc, eq, inArray, sql } from "drizzle-orm";
import { Array, Effect, Option, pipe, Schema, String } from "effect";

import type { MailDomainInput } from "#domain/MailDomains";
import { type Email, HostName } from "#domain/Text";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, inquiry, Office, operation } from "./Operation.ts";

const { mailDomains } = tables;

export const list = Database.use(({ read }) => read.select().from(mailDomains).orderBy(asc(mailDomains.domain))).pipe(
  Effect.withSpan("MailDomains.list"),
);

export const add = Effect.fn("MailDomains.add")(function* ({ domain }: MailDomainInput) {
  const writer = yield* Writer;
  yield* writer.insert(mailDomains).values({ domain });
  yield* audit({ _tag: "RecordSaved", record: "mail_domain", name: domain });
});

export const remove = Effect.fn("MailDomains.remove")(function* (domain: HostName) {
  const writer = yield* Writer;
  yield* asked(first(writer.delete(mailDomains).where(eq(mailDomains.domain, domain)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "mail_domain", name: domain });
});

/** The domain of an address, and those that it is below. */
const domainsOf = (email: Email): Array<HostName> =>
  pipe(
    Option.toArray(Schema.decodeOption(HostName)(String.replace(/^.*@/, "")(email))),
    Array.flatMap((host) => {
      const labels = String.split(".")(host);
      return Array.map(Array.range(2, labels.length), (count) =>
        HostName.make(Array.join(Array.takeRight(labels, count), ".")),
      );
    }),
  );

/**
 * Refuses an address at such a domain and counts that, in an operation of its own,
 * as the one that wants it ends here.
 */
export const admit = Effect.fn("MailDomains.admit")(function* (email: Email) {
  const { read } = yield* Database;
  const isRefused = inArray(mailDomains.domain, domainsOf(email));
  if ((yield* inquiry(read.$count(mailDomains, isRefused))) === 0) return undefined;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      yield* writer
        .update(mailDomains)
        .set({ attempts: sql`${mailDomains.attempts} + 1`, lastAttemptAt: now })
        .where(isRefused);
    }),
  );
  return yield* refuse("email_domain_refused");
});
