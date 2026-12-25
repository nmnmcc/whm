/** With what somebody new signs in from then on: a passkey that their device makes, or a password that they choose. */
import { Effect, Redacted, Schema } from "effect";

import { type Failure, isRefusal } from "#components/Failure";
import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import type { SharedClient } from "#components/SharedClient";
import type { Wording } from "#components/Words";
import type { FirstKey } from "#domain/Credentials";
import { NewPassword } from "#domain/Password";

import { makePasskey } from "./Passkeys.ts";

/** The password, or nothing for whoever signs in with a passkey. */
export const KeyInput = Schema.NullOr(NewPassword);

/** What the server gets. A device makes a passkey only once the browser has shown whose address it is. */
export const keyFor = Effect.fnUntraced(function* (
  { entrance }: SharedClient["Service"],
  password: typeof KeyInput.Type,
) {
  if (password !== null) return { password } satisfies FirstKey;
  return { passkey: yield* makePasskey(yield* entrance.proposeFirstPasskey()) } satisfies FirstKey;
});

type Cell<Whole> = Form.Cell<Redacted.Redacted | null, Whole>;

/** The choice, with the field for the password if it is that. */
export const KeyFields = <M, Whole extends object>(
  { messages }: Pick<Wording, "messages">,
  fields: Fields<M, Whole>,
  password: Cell<Whole>,
) => {
  const { security, signIn } = messages.entrance;
  return [
    fields.segments(
      {
        path: "way",
        value: password.value === null ? "passkey" : "password",
        set: (way) => password.set(way === "passkey" ? null : Redacted.make("")),
      },
      {
        label: security.ways.title,
        options: [
          { value: "passkey", label: signIn.passkey },
          { value: "password", label: signIn.password },
        ],
      },
    ),
    password.value !== null && fields.newPassword({ ...password, value: password.value }, signIn.password),
  ] as const;
};

/** The password, if it was refused. */
export const blamed = <Whole>(failure: Failure, { path, set, value }: Cell<Whole>) =>
  value !== null && isRefusal(failure, "password_short", "password_leaked", "password_used")
    ? { path, set, value }
    : null;
