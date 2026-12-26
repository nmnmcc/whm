/** Who keeps the mailbox of an address: a service that is known, or somebody with servers of their own. */
import { Array, Effect, Option, Order, Schema, String } from "effect";

import type { Encryption, MailKeeper, MailServer } from "#domain/MailAccounts";
import { type Email, HostName, mailDomainOf } from "#domain/Text";

import { beyond } from "../database/Changes.ts";
import { recordsOf } from "../Hosted.ts";
import { withoutDot } from "../modules/NameServers.ts";

/** Somebody waits for the form, which does as well without an answer. */
const patience = "3 seconds";

const isWithin = (parent: string) => String.endsWith(`.${parent}`);

/**
 * The server that a domain names for something (RFC 6186 and 8314). It says with nothing but a dot that there is none,
 * which is no name that could be read.
 */
const serverFor = Effect.fnUntraced(function* (domain: HostName, service: string, encryption: Encryption) {
  const found = yield* Effect.orElseSucceed(recordsOf(`_${service}._tcp.${domain}`, "SRV"), () => []);
  const best = Array.head(Array.sortWith(found, ({ priority }) => priority, Order.Number));
  return Option.getOrNull(
    Option.flatMap(best, ({ port, target }) =>
      Option.map(Schema.decodeOption(HostName)(withoutDot(target)), (hostname): MailServer => ({
        hostname,
        port,
        encryption,
      })),
    ),
  );
});

const unknown: MailKeeper = { service: "Password", imap: null, smtp: null };

const lookedUp = Effect.fnUntraced(function* (domain: HostName) {
  const exchanges = Array.map(yield* recordsOf(domain, "MX"), ({ exchange }) =>
    String.toLowerCase(withoutDot(exchange)),
  );
  const goesTo = (...parents: ReadonlyArray<string>) =>
    Array.some(exchanges, (exchange) => Array.some(parents, (parent) => isWithin(parent)(exchange)));
  if (goesTo("google.com", "googlemail.com")) return { ...unknown, service: "Google" } satisfies MailKeeper;
  if (goesTo("mail.protection.outlook.com", "mx.microsoft")) {
    return { ...unknown, service: "Microsoft" } satisfies MailKeeper;
  }
  const [imap, smtp] = yield* Effect.all(
    [serverFor(domain, "imaps", "implicit"), serverFor(domain, "submissions", "implicit")],
    { concurrency: 2 },
  );
  return { ...unknown, imap, smtp: smtp ?? (yield* serverFor(domain, "submission", "starttls")) } satisfies MailKeeper;
});

export const keeperOf = Effect.fn("Keeper.keeperOf")(function* (address: Email) {
  yield* beyond;
  return yield* Option.match(Schema.decodeOption(HostName)(mailDomainOf(address)), {
    onNone: () => Effect.succeed(unknown),
    onSome: (name) =>
      lookedUp(name).pipe(
        Effect.timeoutOrElse({ duration: patience, orElse: () => Effect.succeed(unknown) }),
        Effect.orElseSucceed(() => unknown),
      ),
  });
});
