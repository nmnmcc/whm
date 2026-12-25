/**
 * What a browser has begun to sign in with, as the server knows it: a code
 * that was sent, a second step that is missing, or a new password that is to
 * be chosen. Each command changes that, and the page shows what comes next.
 */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, UiHttpApi } from "effect/ui";

import { changing, known } from "#components/Everything";
import { Failure } from "#components/Failure";
import { shared, SharedClient } from "#components/SharedClient";
import { LinkToken, PasswordChosen } from "#domain/Credentials";
import { Language } from "#domain/Language";
import { Email } from "#domain/Text";
import { CodePurpose } from "#domain/Vocabulary";

import { KeyInput } from "./FirstKey.ts";
import { makePasskey } from "./Passkeys.ts";

const group = "entrance";
const step = { ...shared, ...changing, group } as const;

export class GetBegun extends UiHttpApi.QueryService<GetBegun>()("entrance/GetBegun", {
  ...shared,
  ...known,
  group,
  endpoint: "begun",
}) {}

export class EnterPassword extends UiHttpApi.CommandService<EnterPassword>()("entrance/EnterPassword", {
  ...step,
  endpoint: "signIn",
}) {}

/** Sends a code to an address. Whoever wants an account may have none yet, and is written to in the language of the page. */
export class SendCode extends Command.Service<SendCode>()("entrance/SendCode", {
  ...changing,
  args: { email: Schema.toType(Email), purpose: CodePurpose, language: Language },
  success: Schema.Void,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ email, language, purpose }) =>
        (purpose === "account"
          ? entrance.requestAccountCode({ payload: { email, language } })
          : entrance.requestCode({ params: { realm: "customer" }, payload: { email, purpose } })
        ).pipe(HttpApiClientError.wrap);
    }),
  );
}

export class EnterCode extends UiHttpApi.CommandService<EnterCode>()("entrance/EnterCode", {
  ...step,
  endpoint: "enterCode",
}) {}

export class ShowSecondStep extends UiHttpApi.CommandService<ShowSecondStep>()("entrance/ShowSecondStep", {
  ...step,
  endpoint: "showSecondStep",
}) {}

/** Looks again and again, while the browser waits for somebody to let it in. */
export class GetRecovery extends UiHttpApi.QueryService<GetRecovery>()("entrance/GetRecovery", {
  ...shared,
  ...known,
  group,
  endpoint: "recovery",
  staleTime: "0 seconds",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value?.waiting?.isLetIn === false ? "3 seconds" : undefined,
}) {}

export class AskToBeLetIn extends UiHttpApi.CommandService<AskToBeLetIn>()("entrance/AskToBeLetIn", {
  ...step,
  endpoint: "askToBeLetIn",
}) {}

export class EnterLetIn extends UiHttpApi.CommandService<EnterLetIn>()("entrance/EnterLetIn", {
  ...step,
  endpoint: "enterLetIn",
}) {}

/** Chooses a new password. Who gives none has their device make a passkey, which takes its place. */
export class ChoosePassword extends Command.Service<ChoosePassword>()("entrance/ChoosePassword", {
  args: {
    token: Schema.toType(Schema.NullOr(LinkToken)),
    password: Schema.toType(KeyInput),
    endsOthers: Schema.Boolean,
  },
  success: Schema.toType(PasswordChosen),
  error: Failure,
  // The recovery codes for a passkey stay on the page until they are kept, although nothing is under way any more.
  invalidates: ({ password }) => (password === null ? [] : changing.invalidates()),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ endsOthers, password, token }) =>
        Effect.gen(function* () {
          const key =
            password === null
              ? { passkey: yield* makePasskey(yield* entrance.proposePasskeyInstead({ payload: { token } })) }
              : { password };
          return yield* entrance.resetPassword({ payload: { token, key, endsOthers } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

/** Has somebody begin with another address. */
export class StartAnew extends UiHttpApi.CommandService<StartAnew>()("entrance/StartAnew", {
  ...step,
  endpoint: "forget",
}) {}
