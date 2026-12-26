/**
 * Other programs of the operator, such as a forum or a status page, in which
 * people sign in with their sign-in here: wsctl is a provider of OpenID Connect
 * for them. Someone allows a program once to learn of them what it asks for.
 */
import { Array, Schema, String } from "effect";

import { ApplicationId, UserId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { expects } from "./Problem.ts";
import { SecretView } from "./Secrets.ts";
import { Email, Line, WebAddress } from "./Text.ts";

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

/** What can go wrong when a program sends somebody here, and when it changes its code. */
export const SignInFailure = Schema.Literals([
  /** The return address is not one of its own. This happens before anybody sees a page of the program again. */
  "address",
  /** It asked for something that wsctl does not know, or did not ask for who somebody is. */
  "request",
  "secret",
  /** The code was over, used before, or shown with other details than it was asked for with. */
  "code",
]);
export type SignInFailure = typeof SignInFailure.Type;

/** How it ended that a program sent somebody here. To say no is nobody's failure. */
export const SignInEnd = Schema.Literals(["done", "denied", ...SignInFailure.literals]);
export type SignInEnd = typeof SignInEnd.Type;

/** What is told of the sign-ins at a program in the last days, and whom it knows. */
export const SignInsThere = Schema.Struct({
  /** How often people signed in there today, and how often that failed. */
  today: Schema.Struct({ done: Schema.Int, failed: Schema.Int }),
  /** What went wrong in the last 30 days, the most frequent first. */
  failures: Schema.Array(Schema.Struct({ why: SignInFailure, count: Schema.Int, lastAt: Schema.DateTimeUtc })),
  /** Who signed in there last, for those who may see customers. */
  lately: Schema.NullOr(Schema.Array(Schema.Struct({ id: UserId, name: Schema.String, at: Schema.DateTimeUtc }))),
  /** The secrets that it can show, the present one first. */
  secrets: Schema.Array(SecretView),
});
export type SignInsThere = typeof SignInsThere.Type;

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

/** What a program learns of someone, under the names that the standard gives it. */
export const Claims = Schema.Struct({
  /** Who they are, by an ID that stays the same whatever else changes. */
  sub: Schema.String,
  name: Schema.optionalKey(Schema.String),
  /** The language that they read. */
  locale: Schema.optionalKey(Language),
  email: Schema.optionalKey(Email),
  /** Whether they have shown that the address is theirs. */
  email_verified: Schema.optionalKey(Schema.Boolean),
});
export type Claims = typeof Claims.Type;

/** What someone is asked before a program learns of them: which one it is, and what is sent to it. */
export const ConsentView = Schema.Struct({
  name: Line,
  address: WebAddress,
  claims: Claims,
  /** Whether they have allowed all of it, so that nobody has to be asked. */
  isAllowed: Schema.Boolean,
});
export type ConsentView = typeof ConsentView.Type;

/** Where the browser goes on: back to the program. */
export const Onward = Schema.Struct({ url: Schema.String });
