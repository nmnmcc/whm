/** How whoever is signed in does that, for administrators and customers alike. */
import { Effect } from "effect";

import { CurrentPerson } from "#domain/api/Access";
import type { PasswordChange, TotpActivation } from "#domain/Credentials";
import type { PasskeyId, SessionId } from "#domain/Ids";
import type { NewPasskey } from "#domain/Passkeys";
import type { Person } from "#domain/Person";

import * as Credentials from "../Credentials.ts";
import { inquiry, operation } from "../Operation.ts";
import * as SecondSteps from "../SecondSteps.ts";
import * as Sessions from "../Sessions.ts";

/** Changes how whoever is signed in does that. */
const own = <A, E, R>(change: (person: Person) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentPerson, ({ person }) => operation(change(person)));

export const signIn = {
  signIn: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(Credentials.view(person))),
  sessions: () => Effect.flatMap(CurrentPerson, ({ person, token }) => inquiry(Sessions.list(person, token))),
  endOtherSessions: () =>
    Effect.flatMap(CurrentPerson, ({ person, token }) => operation(Sessions.endOthers(person, token))),
  endSession: ({ params }: { readonly params: { readonly id: SessionId } }) =>
    own((person) => Sessions.endOne(person, params.id)),
  changePassword: ({ payload }: { readonly payload: typeof PasswordChange.Type }) =>
    Effect.flatMap(CurrentPerson, ({ person, token }) => Credentials.changePassword(person, payload.password, token)),
  proposeTotp: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(SecondSteps.proposeTotp(person))),
  enableTotp: ({ payload }: { readonly payload: TotpActivation }) =>
    own((person) => SecondSteps.enableTotp(person, payload)),
  disableTotp: () => own(SecondSteps.disableTotp),
  proposePasskey: () => Effect.flatMap(CurrentPerson, ({ person }) => inquiry(SecondSteps.proposePasskey(person))),
  addPasskey: ({ payload }: { readonly payload: NewPasskey }) =>
    own((person) => SecondSteps.addPasskey(person, payload)),
  removePasskey: ({ params }: { readonly params: { readonly id: PasskeyId } }) =>
    own((person) => SecondSteps.removePasskey(person, params.id)),
  renewCodes: () => own(SecondSteps.renewCodes),
};
