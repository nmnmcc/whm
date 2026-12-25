/**
 * Asks the browser for passkeys: to have a device make one, and to have it
 * show one. Nobody can tell whether someone has no passkey, has changed their
 * mind, or has a browser that knows of none, so that all of it is the same.
 */
import { Effect, Option, Schema, Semaphore } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { Failure } from "#components/Failure";
import { SharedClient } from "#components/SharedClient";
import { Realm } from "#domain/Access";
import { Refused } from "#domain/Errors";
import {
  type NewPasskey,
  PasskeyAlgorithm,
  type PasskeyCreated,
  PasskeyInput,
  type PasskeyOffer,
  type PasskeyProof,
  type PasskeyRequest,
} from "#domain/Passkeys";
import { RecoveryCodes } from "#domain/Password";

const missing = new Refused({ rule: "passkey_missing" });
const asking = <A>(ask: (signal: AbortSignal) => Promise<A>) => Effect.tryPromise({ try: ask, catch: () => missing });

/** Browsers hand over memory that others may hold too. */
const own = (bytes: ArrayBuffer) => new Uint8Array(bytes);

const readAlgorithm = Schema.decodeUnknownEffect(PasskeyAlgorithm);

/** Where a passkey is kept: on the device in front of somebody, on another that is near, or on a key to plug in. */
const Place = Schema.Literals(["here", "elsewhere", "key"]);
type Place = typeof Place.Type;

/** What somebody says of a new passkey. */
export const PasskeyDraft = Schema.Struct({ ...PasskeyInput.fields, place: Place });

/** What a browser asks for first. The older ones know only whether it is the device itself. */
const kinds: Readonly<Record<Place, { readonly attachment: AuthenticatorAttachment; readonly hint: string }>> = {
  here: { attachment: "platform", hint: "client-device" },
  elsewhere: { attachment: "cross-platform", hint: "hybrid" },
  key: { attachment: "cross-platform", hint: "security-key" },
};

const offerFor = ({ authenticatorSelection, ...offer }: PasskeyOffer, place: Place) => ({
  ...offer,
  authenticatorSelection: { ...authenticatorSelection, authenticatorAttachment: kinds[place].attachment },
  hints: [kinds[place].hint],
});

/**
 * Has a device make a passkey. What a browser hands over could write itself as JSON, but a password manager may have put
 * something of its own in its place, which fails at that. So the parts are taken one by one, here and below.
 */
export const makePasskey = Effect.fnUntraced(function* (offer: PasskeyOffer) {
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

/** A browser asks for one passkey at a time. Whoever presses the button does not wait for what is only offered. */
const turn = Semaphore.makeUnsafe(1);

/** Has a device show a passkey, or offers those that there are with what the browser fills in. */
export const showPasskey = Effect.fnUntraced(function* (
  request: PasskeyRequest,
  mediation: "conditional" | "optional" = "optional",
) {
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(request);
  const credential = yield* turn.withPermit(
    asking((signal) => navigator.credentials.get({ signal, mediation, publicKey })),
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
  ({ input: { name, place } }: { readonly input: typeof PasskeyDraft.Type }) =>
    Effect.gen(function* () {
      const offer = yield* proposePasskey();
      return yield* addPasskey({ payload: { name, created: yield* makePasskey(offerFor(offer, place)) } });
    });

/** What the command of each side for this has in common. */
export const addition = { args: { input: Schema.toType(PasskeyDraft) }, success: RecoveryCodes, error: Failure };

/** Signs in with a passkey alone, which the button for it asks for. */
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

/** Signs in with a passkey as the second step. */
export class ProveWithPasskey extends Command.Service<ProveWithPasskey>()("entrance/ProveWithPasskey", {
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
          const request = yield* entrance.requestSecondPasskey({ params });
          yield* entrance.showSecondStep({ params, payload: { passkey: yield* showPasskey(request) } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

const canOffer = Effect.suspend(() =>
  "PublicKeyCredential" in window
    ? Effect.promise(() => PublicKeyCredential.isConditionalMediationAvailable())
    : Effect.succeed(false),
);

/** What the browser asks with is good for five minutes, while the page may wait for longer. */
const patience = "4 minutes";

/**
 * Offers the passkeys of a device among what the browser fills in for the
 * address, for as long as somebody lets it. Nobody has asked for that, so that
 * nothing is said if there are none. Ends once somebody has signed in with one.
 */
export const enterWithOffered = Effect.fn("Passkeys.enterWithOffered")(function* (realm: Realm) {
  if (!(yield* canOffer)) return yield* Effect.never;
  const { entrance } = yield* SharedClient;
  const params = { realm };
  const shown = yield* entrance.requestPasskey({ params }).pipe(
    Effect.flatMap((request) => Effect.timeoutOption(showPasskey(request, "conditional"), patience)),
    Effect.repeat({ until: Option.isSome }),
    Effect.catch(() => Effect.never),
  );
  return yield* Option.match(shown, {
    onNone: () => Effect.never,
    onSome: (payload) => HttpApiClientError.wrap(entrance.signInWithPasskey({ params, payload })),
  });
});
