/** How whoever is signed in does that, for administrators and customers alike. */
import { Effect } from "effect";

import { CurrentPerson } from "#domain/api/Access";
import type { Confirmation, PasswordChange, TotpActivation } from "#domain/Credentials";

import * as Credentials from "../Credentials.ts";
import { inquiry } from "../Operation.ts";

export const signIn = {
  signIn: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(Credentials.view(person))),
  changePassword: ({ payload }: { readonly payload: PasswordChange }) =>
    Effect.flatMap(CurrentPerson, ({ person, token }) => Credentials.changePassword(person, payload, token)),
  proposeTotp: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(Credentials.proposeTotp(person))),
  enableTotp: ({ payload }: { readonly payload: TotpActivation }) =>
    Effect.flatMap(CurrentPerson, ({ person }) => Credentials.enableTotp(person, payload)),
  disableTotp: ({ payload }: { readonly payload: typeof Confirmation.Type }) =>
    Effect.flatMap(CurrentPerson, ({ person }) => Credentials.disableTotp(person, payload.password)),
};
