/** Where an administrator comes back to who has let wsctl into a mailbox, on a page of whoever keeps it. */
import { Effect, Option, Predicate, Record } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { staffCookie } from "#domain/api/Access";
import { consentPath } from "#domain/MailAccounts";
import { grants } from "#domain/Permission";

import { Actor, inPerson } from "../Actor.ts";
import * as MailAccounts from "../MailAccounts.ts";
import * as Sessions from "../Sessions.ts";
import { mailAccountPage, mailAccountsPage } from "../Site.ts";

/**
 * Keeps what the administrator has brought along, and sends them to the page
 * of the account. Whoever is not signed in, or was not sent there, only gets
 * to the list, or is asked to sign in.
 */
const returned = Effect.gen(function* () {
  const ip = yield* address;
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const session = yield* Sessions.staffOf(yield* HttpApiBuilder.securityDecode(staffCookie), ip);
  // Whoever looks as another role changes nothing, although this is a page that they come to.
  const admin = Option.filter(session, ({ looksAs, permissions }) => looksAs === null && grants(permissions, "all"));
  if (Option.isNone(admin)) return yield* mailAccountsPage;
  const { id } = admin.value;
  return yield* MailAccounts.consented(parameters, id).pipe(
    Effect.provideService(Actor, inPerson(id, ip)),
    Effect.flatMap(mailAccountPage),
    Effect.catchTag(["Refused", "NotFound"], () => mailAccountsPage),
  );
}).pipe(Effect.map((page) => HttpServerResponse.redirect(page, { status: 303 })));

export const route = HttpRouter.route("GET", consentPath, returned);
import { address } from "./Whence.ts";
