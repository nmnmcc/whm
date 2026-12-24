/**
 * Links with which a customer sees the new password of a service, so that no mail has it. Each shows it once, and only
 * as long as it is still the password and the service still theirs.
 */
import { and, eq, gt } from "drizzle-orm";
import { DateTime, Duration, Effect, Predicate, Redacted } from "effect";

import type { PasswordLink } from "#domain/Services";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, first, inquiry, Office, operation, withAccount } from "./Operation.ts";
import { ofService, serviceName } from "./Reference.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Services from "./Services.ts";
import { servicePasswordPage } from "./Site.ts";

const { passwordLinks, services } = tables;

/** Sends the customer a link to the password that a service has now. */
export const send = Effect.fn("PasswordLinks.send")(function* ({
  customerId,
  id: serviceId,
}: Pick<Services.Service, "customerId" | "id">) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { digest, token } = yield* Tokens.make;
  const until = DateTime.addDuration(now, Duration.days(1));
  const link = { customerId, digest, expiresAt: until };
  yield* writer
    .insert(passwordLinks)
    .values({ serviceId, ...link })
    .onConflictDoUpdate({ target: passwordLinks.serviceId, set: link });
  const { href } = yield* servicePasswordPage(token);
  yield* mail({ _tag: "Owner", customerId }, { _tag: "ServicePassword", serviceId, until, link: Redacted.make(href) });
});

const find = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { customerId, digest, expiresAt, serviceId } = passwordLinks;
  return yield* first(
    read
      .select({ until: expiresAt, id: services.id, customerId, digest })
      .from(passwordLinks)
      .innerJoin(services, and(eq(services.id, serviceId), eq(services.customerId, customerId)))
      .where(and(eq(digest, yield* Tokens.digestOf(token)), gt(expiresAt, now))),
  );
});

/** What a link shows the password of, or nothing if it does not work any more. */
export const view = Effect.fn("PasswordLinks.view")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const found = yield* find(token);
  if (found === undefined) return null;
  const service = yield* asked(
    read.query.services.findFirst({
      where: { id: found.id },
      columns: { ...ofService.columns, username: true },
      with: { ...ofService.with, server: { columns: { hostname: true } } },
    }),
  );
  return {
    service: serviceName(service),
    hostname: service.server?.hostname ?? null,
    username: service.username,
    until: found.until,
  } satisfies PasswordLink;
});

/** Shows the password, and uses up the link. */
export const follow = Effect.fn("PasswordLinks.follow")(function* (token: Redacted.Redacted) {
  const { customerId, digest, id } = yield* inquiry(
    Effect.filterOrElse(find(token), Predicate.isNotUndefined, () => refuse("link_expired")),
  );
  return yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        // Of two who follow it at the same time, one comes too late.
        const taken = yield* first(writer.delete(passwordLinks).where(eq(passwordLinks.digest, digest)).returning());
        return taken === undefined ? yield* refuse("link_expired") : yield* Services.password(id);
      }),
    ),
  );
});
