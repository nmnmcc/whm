/**
 * Asks the browser for passkeys: to have a device make one, and to have it
 * show one. Nobody can tell whether someone has no passkey, has changed their
 * mind, or has a browser that knows of none, so that all of it is the same.
 */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Failure } from "#components/Failure";
import { SharedClient } from "#components/SharedClient";
import { Realm } from "#domain/Access";
import { SignIn, SignInAnswer } from "#domain/Credentials";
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

/** Browsers hand over memory that others may hold too. */
const own = (bytes: ArrayBuffer) => new Uint8Array(bytes);

const readAlgorithm = Schema.decodeUnknownEffect(PasskeyAlgorithm);

/**
 * Has a device make a passkey. What a browser hands over could write itself as JSON, but a password manager may have put
 * something of its own in its place, which fails at that. So the parts are taken one by one, here and below.
 */
const made = Effect.fnUntraced(function* (offer: PasskeyOffer) {
  const credential = yield* asking((signal) =>
    navigator.credentials.create({ signal, publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(offer) }),
  );
  if (!(credential instanceof PublicKeyCredential)) return yield* missing;
  const { rawId, response } = credential;
  if (!(response instanceof AuthenticatorAttestationResponse)) return yield* missing;
  const publicKey = response.getPublicKey();
  if (publicKey === null) return yield* missing;
  const created: PasskeyCreated = {
    id: own(rawId),
    response: {
      clientDataJSON: own(response.clientDataJSON),
      authenticatorData: own(response.getAuthenticatorData()),
      publicKey: own(publicKey),
      publicKeyAlgorithm: yield* Effect.mapError(readAlgorithm(response.getPublicKeyAlgorithm()), () => missing),
    },
  };
  return created;
});

/** Has a device show a passkey. */
export const showPasskey = Effect.fnUntraced(function* (request: PasskeyRequest) {
  const credential = yield* asking((signal) =>
    navigator.credentials.get({ signal, publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(request) }),
  );
  if (!(credential instanceof PublicKeyCredential)) return yield* missing;
  const { rawId, response } = credential;
  if (!(response instanceof AuthenticatorAssertionResponse)) return yield* missing;
  const proof: PasskeyProof = {
    id: own(rawId),
    response: {
      clientDataJSON: own(response.clientDataJSON),
      authenticatorData: own(response.authenticatorData),
      signature: own(response.signature),
    },
  };
  return proof;
});

/** The two calls that a side has for a new passkey. */
interface Calls<E> {
  readonly proposePasskey: () => Effect.Effect<PasskeyOffer, E>;
  readonly addPasskey: (request: { readonly payload: NewPasskey }) => Effect.Effect<typeof RecoveryCodes.Type, E>;
}

/** Has a device make a passkey, once the server has agreed to it. */
export const adding =
  <E>({ addPasskey, proposePasskey }: Calls<E>) =>
  ({ input: { name } }: { readonly input: PasskeyInput }) =>
    Effect.gen(function* () {
      const offer = yield* proposePasskey();
      return yield* addPasskey({ payload: { name, created: yield* made(offer) } });
    });

/** What the command of each side for this has in common. */
export const addition = { args: { input: Schema.toType(PasskeyInput) }, success: RecoveryCodes, error: Failure };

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
          const passkey = yield* showPasskey(request);
          const answer = yield* entrance.signIn({ params: { realm }, payload: { ...credentials, passkey } });
          return { answer, credentials };
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

/** Signs in with a passkey alone. */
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
          yield* entrance.signInWithPasskey({ params, payload: yield* showPasskey(request) });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}
