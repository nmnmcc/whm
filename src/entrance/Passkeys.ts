/**
 * Asks the browser for passkeys: to have a device make one, and to have it
 * show one. Nobody can tell whether someone has no passkey, has changed their
 * mind, or has a browser that knows of none, so that all of it is the same.
 */
import { Array, Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Failure } from "#components/Failure";
import { SharedClient } from "#components/SharedClient";
import { Realm } from "#domain/Access";
import { type Confirmation, SignIn, SignInAnswer } from "#domain/Credentials";
import { Refused } from "#domain/Errors";
import {
  type NewPasskey,
  PasskeyAlgorithm,
  type PasskeyCreated,
  PasskeyInput,
  type PasskeyOffer,
  type PasskeyProof,
  PasskeyRequest,
} from "#domain/Passkeys";
import { RecoveryCodes } from "#domain/Password";

const missing = new Refused({ rule: "passkey_missing" });
const asking = <A>(ask: (signal: AbortSignal) => Promise<A>) => Effect.tryPromise({ try: ask, catch: () => missing });

/** Browsers take no bytes that others may hold too. */
const own = (bytes: ArrayBuffer | Uint8Array) => new Uint8Array(bytes);

const named = (credentials: ReadonlyArray<Uint8Array>) =>
  Array.map(credentials, (id) => ({ type: "public-key" as const, id: own(id) }));

const readAlgorithm = Schema.decodeUnknownEffect(PasskeyAlgorithm);

const made = Effect.fnUntraced(function* ({ challenge, company, existing, host, user }: PasskeyOffer) {
  const credential = yield* asking((signal) =>
    navigator.credentials.create({
      signal,
      publicKey: {
        challenge: own(challenge),
        rp: { id: host, name: company },
        user: { id: own(user.handle), name: user.email, displayName: user.name },
        pubKeyCredParams: Array.map(PasskeyAlgorithm.literals, (alg) => ({ type: "public-key", alg })),
        excludeCredentials: named(existing),
        // Best is one that signs in alone, but a simple key is a good second step too.
        authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
        attestation: "none",
      },
    }),
  );
  if (!(credential instanceof PublicKeyCredential)) return yield* missing;
  const { rawId, response } = credential;
  if (!(response instanceof AuthenticatorAttestationResponse)) return yield* missing;
  const publicKey = response.getPublicKey();
  if (publicKey === null) return yield* missing;
  const created: PasskeyCreated = {
    credential: own(rawId),
    clientData: own(response.clientDataJSON),
    authenticatorData: own(response.getAuthenticatorData()),
    publicKey: own(publicKey),
    algorithm: yield* Effect.mapError(readAlgorithm(response.getPublicKeyAlgorithm()), () => missing),
  };
  return created;
});

const shown = Effect.fnUntraced(function* (
  { allowed, challenge, host }: PasskeyRequest,
  userVerification: "preferred" | "required",
) {
  const credential = yield* asking((signal) =>
    navigator.credentials.get({
      signal,
      publicKey: { challenge: own(challenge), rpId: host, allowCredentials: named(allowed), userVerification },
    }),
  );
  if (!(credential instanceof PublicKeyCredential)) return yield* missing;
  const { rawId, response } = credential;
  if (!(response instanceof AuthenticatorAssertionResponse)) return yield* missing;
  const proof: PasskeyProof = {
    credential: own(rawId),
    clientData: own(response.clientDataJSON),
    authenticatorData: own(response.authenticatorData),
    signature: own(response.signature),
  };
  return proof;
});

/** The two calls that a side has for a new passkey. */
interface Calls<E> {
  readonly proposePasskey: (request: { readonly payload: typeof Confirmation.Type }) => Effect.Effect<PasskeyOffer, E>;
  readonly addPasskey: (request: { readonly payload: NewPasskey }) => Effect.Effect<typeof RecoveryCodes.Type, E>;
}

/** Has a device make a passkey, once the server has agreed to it. */
export const adding =
  <E>({ addPasskey, proposePasskey }: Calls<E>) =>
  ({ input: { name, password } }: { readonly input: PasskeyInput }) =>
    Effect.gen(function* () {
      const offer = yield* proposePasskey({ payload: { password } });
      return yield* addPasskey({ payload: { name, created: yield* made(offer) } });
    });

/** What the command of each side for this has in common. */
export const addition = { args: { input: Schema.toType(PasskeyInput) }, success: RecoveryCodes, error: Failure };

/** Has a device show a passkey, besides what someone has shown already. */
export const showBesides = (request: PasskeyRequest) => shown(request, "preferred");

/** What the server said to someone, and with what they tried to sign in. That is needed again for a second step. */
export const Answer = Schema.Struct({ answer: Schema.toType(SignInAnswer), credentials: Schema.toType(SignIn) });

/** Signs in with the password, and with a code if one was typed. */
export class Enter extends Command.Service<Enter>()("entrance/Enter", {
  args: { realm: Realm, credentials: Schema.toType(SignIn) },
  success: Answer,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ credentials, realm }) =>
        Effect.map(entrance.signIn({ params: { realm }, payload: credentials }), (answer) => ({
          answer,
          credentials,
        })).pipe(HttpApiClientError.wrap);
    }),
  );
}

/** Signs in with a passkey besides the password. */
export class ShowPasskey extends Command.Service<ShowPasskey>()("entrance/ShowPasskey", {
  args: { realm: Realm, credentials: Schema.toType(SignIn), request: PasskeyRequest },
  success: Answer,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ credentials, realm, request }) =>
        Effect.gen(function* () {
          const passkey = yield* shown(request, "preferred");
          const answer = yield* entrance.signIn({ params: { realm }, payload: { ...credentials, passkey } });
          return { answer, credentials };
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

/** Signs in with a passkey alone. The device has to make sure by itself who holds it. */
export class EnterWithPasskey extends Command.Service<EnterWithPasskey>()("entrance/EnterWithPasskey", {
  args: { realm: Realm },
  success: Schema.Void,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ realm }) =>
        Effect.gen(function* () {
          const params = { realm };
          const request = yield* entrance.requestPasskey({ params });
          yield* entrance.signInWithPasskey({ params, payload: yield* shown(request, "required") });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}
