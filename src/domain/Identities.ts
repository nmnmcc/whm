/**
 * Signing in with an account at another service: Google, Microsoft, GitHub, or
 * any that speaks OpenID Connect. Only whoever has connected such an account
 * to themselves signs in with it, and still shows their second step.
 */
import { Schema, SchemaIssue } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { IdentityProviderId, UserId } from "./Ids.ts";
import { Secret } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { Email, Line, Slug, WebAddress } from "./Text.ts";
import { ProviderKind, SignInWay } from "./Vocabulary.ts";

/** Where a service of OpenID Connect says who it is. Nothing is said to it that others could read on the way. */
export const Issuer = WebAddress.check(Schema.makeFilter((url) => url.protocol === "https:", expects("web_address")));

const provider = {
  kind: ProviderKind,
  /** What the button says, such as “Google”. */
  name: Line,
  /** In the address to which the service sends people back, which is given to it once. */
  slug: Slug,
  /** Of any other service, and of a Microsoft directory that lets in only its own people. */
  issuer: Schema.NullOr(Issuer),
  clientId: Line,
  /** The last day on which the service takes the secret, if it ends some day. wsctl says so two weeks before. */
  secretEndsOn: Schema.NullOr(CalendarDate),
};

/** Any other service has to say where it is. */
const hasIssuer = Schema.makeFilter(
  ({ issuer, kind }: { readonly kind: ProviderKind; readonly issuer: URL | null }) =>
    kind !== "oidc" || issuer !== null || { path: ["issuer"], issue: new SchemaIssue.MissingKey(undefined) },
  { expected: "an issuer", problem: { _tag: "Missing" } },
);

export const ProviderInput = Schema.Struct({ ...provider, secret: Secret }).check(hasIssuer);
export type ProviderInput = typeof ProviderInput.Type;

export const ProviderEdit = Schema.Struct({
  ...provider,
  /** Left out if it shall stay. */
  secret: Schema.optionalKey(Secret),
}).check(hasIssuer);
export type ProviderEdit = typeof ProviderEdit.Type;

export const ProviderView = Schema.Struct({
  ...provider,
  /** Whether people are offered to sign in with it. */
  enabled: Schema.Boolean,
  id: IdentityProviderId,
  /** Where the service sends people back to. */
  returnUrl: Schema.String,
  /** How many people have connected an account there. */
  people: Schema.Int,
});
export type ProviderView = typeof ProviderView.Type;

/** Somebody who has connected an account at a service, and how they get in without it. */
export const ProviderPerson = Schema.Struct({
  id: UserId,
  name: Schema.String,
  /** Which of their accounts there it is. */
  email: Schema.NullOr(Email),
  connectedAt: Schema.DateTimeUtc,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** With what else they get in: a password, a passkey, another service, or a code by mail, which is there if nothing else is. */
  others: Schema.Array(SignInWay.pick(["password", "passkey", "service", "mail"])),
});
export type ProviderPerson = typeof ProviderPerson.Type;

export const ProviderPeopleFilter = Schema.Struct({
  /** Only those who have set up nothing else, so that they need a code by mail once the service is gone. */
  only: Schema.optionalKey(Schema.Literal("alone")),
  before: Schema.optionalKey(UserId),
});
export type ProviderPeopleFilter = typeof ProviderPeopleFilter.Type;

/** How a service is no longer offered. */
export const ProviderEnding = Schema.Struct({
  /** Whether those who have set up nothing else hear by mail how they sign in from then on. */
  tells: Schema.Boolean,
});
export type ProviderEnding = typeof ProviderEnding.Type;

/** A service with which people sign in, as the pages offer it. */
export const OtherSignIn = Schema.Struct({ slug: Slug, name: Line });
export type OtherSignIn = typeof OtherSignIn.Type;

/** An account at another service that someone has connected to themselves. */
export const IdentityView = Schema.Struct({
  slug: Slug,
  name: Line,
  /** Which of their accounts there it is. */
  email: Schema.NullOr(Email),
  createdAt: Schema.DateTimeUtc,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type IdentityView = typeof IdentityView.Type;

/** Where the browser goes to the service, and where whoever comes back goes on afterwards. */
export const Departure = Schema.Struct({ next: Schema.String.check(Schema.isMaxLength(2000)) });
export const Destination = Schema.Struct({ url: Schema.String });

/** What the service sent back with the browser. */
export const Return = Schema.Struct({
  /** Nothing if they changed their mind there. */
  code: Schema.NullOr(Schema.Redacted(Schema.String.check(Schema.isMaxLength(4000)))),
  state: Schema.String.check(Schema.isMaxLength(200)),
});
export type Return = typeof Return.Type;

/** What came of coming back from the service. */
export const ReturnAnswer = Schema.TaggedUnion({
  /** Signed in, or connected, and on the way to where they wanted to go. */
  Entered: { next: Schema.String },
  /** They have a second step here, which comes next. */
  SecondStep: { next: Schema.String },
  /** They changed their mind there, and are back on the page from which they went. */
  Declined: { next: Schema.String },
  /** Nobody has connected that account yet. They connect it with one here, or make a new one with it. */
  Unknown: { next: Schema.String },
});
export type ReturnAnswer = typeof ReturnAnswer.Type;

/** What the service has told of someone whose account there nobody has connected yet. */
export const Newcomer = Schema.Struct({
  slug: Slug,
  provider: Line,
  name: Schema.String,
  email: Schema.NullOr(Email),
  next: Schema.String,
});
export type Newcomer = typeof Newcomer.Type;
