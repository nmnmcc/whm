/**
 * Passes with which somebody else gets into the control panel of a website for a while. Whoever has the link of one gets
 * to that website and to nothing else of the customer.
 */
import { and, eq, gt, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Predicate, Redacted, Struct } from "effect";

import type { PassId, ServiceId, UserId } from "#domain/Ids";
import type { Shortcut } from "#domain/Modules";
import type { Pass, PassInput, PassView } from "#domain/Passes";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { ofGivers, standing } from "./Givers.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import {
  Account,
  asked,
  auditAccount,
  first,
  inquiry,
  known,
  ofAccount,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import * as Provisioning from "./Provisioning.ts";
import { ofService, serviceName } from "./Reference.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Services from "./Services.ts";
import { passPage } from "./Site.ts";

const { passes } = tables;

const byAccount: Limits.Limit = { limit: 20, window: "1 day" };
const toAddress: Limits.Limit = { limit: 10, window: "1 day" };
/** Each sign-in is a call to the panel, which somebody without an account has made. */
const byPass: Limits.Limit = { limit: 30, window: "1 hour" };

/** So many are listed. Those that are over are forgotten after a while. */
const listed = 50;

/** The passes for a service of the account, the latest first. */
export const list = Effect.fn("Passes.list")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const service = yield* Services.serviceOf(id);
  const stands = yield* standing("services.access");
  const found = yield* read.query.passes.findMany({
    where: { serviceId: id },
    with: { service: { columns: {}, with: { customer: ofGivers } } },
    orderBy: { createdAt: "desc", id: "desc" },
    limit: listed,
  });
  return Array.map(found, ({ service: { customer }, ...pass }): Pass => ({
    ...Struct.pick(pass, ["id", "email", "until", "uses"]),
    from: pass.createdAt,
    isOpen:
      DateTime.isGreaterThan(pass.until, now) &&
      Predicate.isNotNull(service.domain) &&
      stands({ giverId: pass.giverId, customer, name: service.domain }),
  }));
});

/** Lets somebody else into the panel of a website for a while, who gets the link to it in a mail. */
export const give = Effect.fn("Passes.give")(function* (giverId: UserId, id: ServiceId, { email, hours }: PassInput) {
  yield* Logins.requireProvenActor;
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  const service = yield* Services.serviceOf(id);
  if (!(yield* Provisioning.abilitiesOf(service)).passes) return yield* refuse("module_unavailable");
  yield* Limits.allow(["passes", customer.id], byAccount);
  yield* Limits.allow(["passes", email], toAddress);
  const { digest, token } = yield* Tokens.make;
  const until = DateTime.add(now, { hours });
  const { id: passId } = yield* known(
    first(writer.insert(passes).values({ serviceId: id, giverId, email, digest, createdAt: now, until }).returning()),
  );
  const reader = yield* read.query.users.findFirst({ where: { email }, columns: { language: true } });
  const { language } = reader ?? customer;
  const { href } = yield* passPage(token);
  yield* mail({ _tag: "Newcomer", email, language }, { _tag: "PassGiven", passId, link: Redacted.make(href) });
  return yield* auditAccount({ _tag: "PassGiven", ...(yield* Services.reference(service)), to: email, until });
});

/** Takes a pass back. Whoever is in the panel already stays there until the panel ends that. */
export const withdraw = Effect.fn("Passes.withdraw")(function* (serviceId: ServiceId, id: PassId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const service = yield* Services.serviceOf(serviceId);
  const { email } = yield* asked(
    first(
      writer
        .update(passes)
        .set({ until: now })
        .where(and(eq(passes.id, id), eq(passes.serviceId, serviceId), gt(passes.until, now)))
        .returning(),
    ),
  );
  yield* auditAccount({ _tag: "PassWithdrawn", ...(yield* Services.reference(service)), to: email });
});

/** The pass that a link is of, as long as it lets somebody in. */
const find = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.passes.findFirst({
    where: { digest: { eq: yield* Tokens.digestOf(token) }, until: { gt: now } },
    with: {
      service: {
        columns: { ...ofService.columns, customerId: true },
        with: { ...ofService.with, customer: ofGivers },
      },
    },
  });
  if (found === undefined) return null;
  const { giverId, service } = found;
  const { customer, domain } = service;
  if (Predicate.isNull(domain) || !(yield* standing("services.access"))({ customer, giverId, name: domain }))
    return null;
  // Its product or its panel may be another one by now.
  const { passes: letsIn, shortcuts } = yield* ofAccount(service.customerId)(
    Effect.flatMap(Services.serviceOf(service.id), Provisioning.abilitiesOf),
  );
  return letsIn ? { ...found, shortcuts } : null;
});

/** What whoever has a link gets into. Nothing if it does not let them in any more. */
export const view = Effect.fn("Passes.view")(function* (token: Redacted.Redacted) {
  const pass = yield* find(token);
  if (Predicate.isNull(pass)) return null;
  const { service, shortcuts, until } = pass;
  return { service: serviceName(service), customer: service.customer.name, until, shortcuts } satisfies PassView;
});

/** Signs whoever has a link in to the panel, or a part of it, once. */
export const signIn = Effect.fn("Passes.signIn")(function* (token: Redacted.Redacted, to: Shortcut | null) {
  const pass = yield* Effect.filterOrElse(inquiry(find(token)), Predicate.isNotNull, () => refuse("link_expired"));
  const { customerId, id } = pass.service;
  yield* Limits.allow(["pass", pass.id], byPass);
  const { service, url } = yield* Provisioning.admit({ customerId, id }, to);
  yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer
          .update(passes)
          .set({ uses: sql`${passes.uses} + 1` })
          .where(eq(passes.id, pass.id));
        yield* auditAccount({ _tag: "PassUsed", ...(yield* Services.reference(service)), by: pass.email });
      }),
    ),
  );
  return url;
});
