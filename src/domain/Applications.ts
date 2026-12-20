/**
 * Other programs of the operator, such as a forum or a status page, in which
 * people sign in with their sign-in here: wsctl is a provider of OpenID Connect
 * for them. Someone allows a program once to learn of them what it asks for.
 */
import { Array, Schema, String } from "effect";

import { ApplicationId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { Line, WebAddress } from "./Text.ts";

const ownMachine = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Where people are sent back to a program, with a code that signs them in
 * there. Nobody may read it on the way, unless it stays on the computer of the
 * browser, and nothing comes after a #, where a script of the page reads it.
 */
export const ReturnAddress = Schema.String.check(
  Schema.isMaxLength(2000),
  Schema.makeFilter((text) => {
    const url = URL.parse(text);
    return (
      url !== null &&
      !String.includes("#")(text) &&
      url.username === "" &&
      (url.protocol === "https:" || (url.protocol === "http:" && Array.contains(ownMachine, url.hostname)))
    );
  }, expects("return_address")),
);

/** What a program may learn of someone: who they are, their name and language, and their address. */
export const Scope = Schema.Literals(["openid", "profile", "email"]);
export type Scope = typeof Scope.Type;

export const ApplicationInput = Schema.Struct({
  name: Line,
  /** Where people find the program. */
  address: WebAddress,
  returnAddresses: Schema.Array(ReturnAddress).check(Schema.isMinLength(1), Schema.isMaxLength(10)),
});
export type ApplicationInput = typeof ApplicationInput.Type;

export const ApplicationView = Schema.Struct({
  ...ApplicationInput.fields,
  id: ApplicationId,
  createdAt: Schema.DateTimeUtc,
  /** How many people have allowed it to know who they are. */
  people: Schema.Int,
});
export type ApplicationView = typeof ApplicationView.Type;

/** With what a program shows that it is itself. The secret is seen once. */
export const ApplicationSecret = Schema.Struct({ clientId: ApplicationId, secret: Schema.Redacted(Schema.String) });
export type ApplicationSecret = typeof ApplicationSecret.Type;

/** A program that someone has allowed to know of them. */
export const AllowedApplication = Schema.Struct({
  id: ApplicationId,
  name: Line,
  address: WebAddress,
  scopes: Schema.Array(Scope),
  allowedAt: Schema.DateTimeUtc,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type AllowedApplication = typeof AllowedApplication.Type;

/** What a program asked for, sealed by wsctl, while someone decides. */
export const Question = Schema.Struct({ request: Schema.String.check(Schema.isMaxLength(4000)) });
export type Question = typeof Question.Type;

/** What someone is asked before a program learns of them for the first time. */
export const ConsentView = Schema.Struct({ name: Line, address: WebAddress, scopes: Schema.Array(Scope) });
export type ConsentView = typeof ConsentView.Type;

/** Where the browser goes on: back to the program. */
export const Onward = Schema.Struct({ url: Schema.String });
