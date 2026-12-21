/** Where an administrator comes back to who has let wsctl into a mailbox, on a page of whoever keeps it. */
import { Effect, Option, Predicate, Record } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { staffCookie } from "#domain/api/Access";
import { consentPath } from "#domain/MailAccounts";
import { grants } from "#domain/Permission";

import { Actor } from "../Actor.ts";
import * as MailAccounts from "../MailAccounts.ts";
import * as Sessions from "../Sessions.ts";
import { mailAccountPage, mailAccountsPage } from "../Site.ts";

/**
 * Keeps what the administrator has brought along, and sends them to the page
 * of the account. Whoever is not signed in, or was not sent there, only gets
 * to the list, or is asked to sign in.
 */
const returned = Effect.gen(function* () {
  const { remoteAddress } = yield* HttpServerRequest.HttpServerRequest;
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const session = yield* Sessions.staffOf(yield* HttpApiBuilder.securityDecode(staffCookie));
  const admin = Option.filter(session, ({ permissions }) => grants(permissions, "settings"));
  if (Option.isNone(admin)) return yield* mailAccountsPage;
  const { id } = admin.value;
  const ip = Option.getOrElse(remoteAddress, () => "");
  return yield* MailAccounts.consented(parameters, id).pipe(
    Effect.provideService(Actor, { _tag: "Admin", id, ip, program: null }),
    Effect.flatMap(mailAccountPage),
    Effect.catchTag(["Refused", "NotFound"], () => mailAccountsPage),
  );
}).pipe(Effect.map((page) => HttpServerResponse.redirect(page, { status: 303 })));

export const layer = HttpRouter.add("GET", consentPath, returned);
