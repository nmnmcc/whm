/** How whoever is signed in does that, for administrators and customers alike. */
import { Effect } from "effect";

import { CurrentPerson } from "#domain/api/Access";
import type { Confirmation, PasswordChange, TotpActivation } from "#domain/Credentials";
import type { PasskeyId } from "#domain/Ids";
import type { NewPasskey } from "#domain/Passkeys";

import * as Credentials from "../Credentials.ts";
import { inquiry, operation } from "../Operation.ts";
import * as SecondSteps from "../SecondSteps.ts";

interface Confirmed {
  readonly payload: typeof Confirmation.Type;
}

export const signIn = {
  signIn: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(Credentials.view(person))),
  changePassword: ({ payload }: { readonly payload: PasswordChange }) =>
    Effect.flatMap(CurrentPerson, ({ person, token }) => Credentials.changePassword(person, payload, token)),
  proposeTotp: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(SecondSteps.proposeTotp(person))),
  enableTotp: ({ payload }: { readonly payload: TotpActivation }) =>
    Effect.flatMap(CurrentPerson, ({ person }) => SecondSteps.enableTotp(person, payload)),
  disableTotp: ({ payload }: Confirmed) =>
    Effect.flatMap(CurrentPerson, ({ person }) => SecondSteps.disableTotp(person, payload.password)),
  proposePasskey: ({ payload }: Confirmed) =>
    Effect.flatMap(CurrentPerson, ({ person }) => SecondSteps.proposePasskey(person, payload.password)),
  addPasskey: ({ payload }: { readonly payload: NewPasskey }) =>
    Effect.flatMap(CurrentPerson, ({ person }) => operation(SecondSteps.addPasskey(person, payload))),
  removePasskey: ({ params, payload }: Confirmed & { readonly params: { readonly id: PasskeyId } }) =>
    Effect.flatMap(CurrentPerson, ({ person }) => SecondSteps.removePasskey(person, params.id, payload.password)),
  renewCodes: ({ payload }: Confirmed) =>
    Effect.flatMap(CurrentPerson, ({ person }) => SecondSteps.renewCodes(person, payload.password)),
};
