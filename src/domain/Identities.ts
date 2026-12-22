/**
 * Signing in with an account at another service: Google, Microsoft, GitHub, or
 * any that speaks OpenID Connect. Only whoever has connected such an account
 * to themselves signs in with it, and still shows their second step.
 */
import { Schema, SchemaIssue, Struct } from "effect";

import { FirstAccount, Registration } from "./Accounts.ts";
import { SignInAnswer } from "./Credentials.ts";
import { IdentityProviderId } from "./Ids.ts";
import { Secret } from "./Modules.ts";
import { Placement } from "./Orders.ts";
import { PasskeyProof } from "./Passkeys.ts";
import { SecondCode } from "./Password.ts";
import { reachable } from "./Phone.ts";
import { expects } from "./Problem.ts";
import { Email, Line, Slug, WebAddress } from "./Text.ts";
import { ProviderKind } from "./Vocabulary.ts";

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
  enabled: Schema.Boolean,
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
  id: IdentityProviderId,
  /** Where the service sends people back to. */
  returnUrl: Schema.String,
  /** How many people have connected an account there. */
  people: Schema.Int,
});
export type ProviderView = typeof ProviderView.Type;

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
  code: Schema.Redacted(Schema.String.check(Schema.isMaxLength(4000))),
  state: Schema.String.check(Schema.isMaxLength(200)),
});
export type Return = typeof Return.Type;

/** What someone still has to show who came back from the service, if they have a second step. */
export const ProvenStep = Schema.Struct({ code: Schema.NullOr(SecondCode), passkey: Schema.optionalKey(PasskeyProof) });
export type ProvenStep = typeof ProvenStep.Type;

/** What came of coming back from the service. */
export const ReturnAnswer = Schema.TaggedUnion({
  /** Signed in, or connected, and on the way to where they wanted to go. */
  Entered: { next: Schema.String },
  SecondStep: SignInAnswer.cases.SecondStep.fields,
  /** Nobody has connected that account yet, and they can make one here with it, on the way to where they wanted to go. */
  Unknown: { next: Schema.String },
});
export type ReturnAnswer = typeof ReturnAnswer.Type;

/** What the service has told of someone who makes an account with it. */
export const Newcomer = Schema.Struct({
  provider: Line,
  name: Schema.String,
  email: Schema.NullOr(Email),
  next: Schema.String,
});
export type Newcomer = typeof Newcomer.Type;

/** An account that is made for whoever has come back from the service. They choose no password. */
export const NewcomerRegistration = reachable(Schema.Struct(Struct.omit(Registration.to.fields, ["password"])));
export type NewcomerRegistration = typeof NewcomerRegistration.Type;

/** The same for an order with which the account comes. */
export const NewcomerOrder = Schema.Struct({
  account: reachable(Schema.Struct(Struct.omit(FirstAccount.to.fields, ["password"]))),
  order: Placement,
});
export type NewcomerOrder = typeof NewcomerOrder.Type;
