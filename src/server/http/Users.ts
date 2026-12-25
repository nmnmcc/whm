import { Effect, Option } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentPerson, CurrentUser } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { UserId } from "#domain/Ids";

import * as Accounts from "../Accounts.ts";
import * as Credentials from "../Credentials.ts";
import { beyond } from "../database/Changes.ts";
import * as Invitations from "../Invitations.ts";
import * as Joining from "../Joining.ts";
import * as LettingIn from "../LettingIn.ts";
import { asked, inquiry, operation } from "../Operation.ts";
import * as OwnAccounts from "../OwnAccounts.ts";
import * as PhonePins from "../PhonePins.ts";
import * as SecondSteps from "../SecondSteps.ts";
import * as Sessions from "../Sessions.ts";
import * as SignInLog from "../SignInLog.ts";
import * as Users from "../Users.ts";
import { asStranger, enter, keepUnderWay, underWay } from "./Entrance.ts";
import { signIn } from "./SignIn.ts";

/** Does something for whoever is signed in. */
const own = <A, E, R>(run: (id: UserId) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentUser, ({ session }) => run(session.id));

export const SelfLive = HttpApiBuilder.group(Api, "self", (handlers) =>
  handlers.handleAll({
    ...signIn,
    // What waits is over after some minutes.
    letIns: () =>
      Effect.flatMap(CurrentPerson, ({ person, token }) =>
        Effect.andThen(beyond, inquiry(LettingIn.listOwn(person, token))),
      ),
    letIn: ({ params, payload }) =>
      Effect.flatMap(CurrentPerson, ({ person, token }) =>
        Effect.map(operation(LettingIn.answerOwn(person, token, params.id, payload.number)), (isLetIn) => ({
          isLetIn,
        })),
      ),
    allowMailCodes: ({ payload }) => own((id) => operation(Credentials.allowMailCodes(id, payload.allowed))),
    keepSecondStep: () => own((id) => operation(SecondSteps.keep({ _tag: "User", id }))),
    get: () => Effect.map(CurrentUser, ({ session: { language, name } }) => ({ language, name })),
    edit: ({ payload }) => own((id) => operation(Users.changeProfile(id, payload))),
    changeEmail: ({ payload }) => own((id) => Credentials.changeEmail(id, payload.email)),
    requestVerification: () => own((id) => operation(Credentials.requestVerification({ _tag: "User", id }))),
    verificationLink: ({ query }) =>
      own((id) => Effect.andThen(beyond, inquiry(Credentials.verificationLink(id, query.token)))),
    verifyEmail: ({ payload }) =>
      Effect.flatMap(CurrentUser, ({ session, token }) =>
        operation(Credentials.verifyEmail(session.id, token, payload.token)),
      ),
    phonePin: () => own((id) => Effect.map(inquiry(PhonePins.of(id)), (pin) => ({ isMade: Option.isSome(pin) }))),
    showPhonePin: () =>
      own((id) => Effect.map(asked(Effect.map(inquiry(PhonePins.of(id)), Option.getOrUndefined)), (pin) => ({ pin }))),
    renewPhonePin: () => own((id) => operation(PhonePins.renew(id))),
    remove: () => own((id) => operation(Users.remove(id))),
    accounts: () => Effect.flatMap(CurrentUser, ({ session }) => inquiry(OwnAccounts.list(session))),
    leaving: ({ params }) =>
      Effect.flatMap(CurrentUser, ({ session }) => inquiry(OwnAccounts.leaving(session, params.id))),
    openAccount: ({ payload }) =>
      Effect.flatMap(CurrentUser, ({ session: { id }, token }) =>
        operation(Effect.tap(Accounts.open(id, payload), (customerId) => Sessions.choose(id, token, customerId))),
      ),
    choose: ({ params }) =>
      Effect.flatMap(CurrentUser, ({ session, token }) => operation(Sessions.choose(session.id, token, params.id))),
    leave: ({ params }) => own((id) => operation(Users.leave(id, params.id))),
    accept: ({ payload }) =>
      Effect.flatMap(CurrentUser, ({ session, token }) => operation(Joining.accept(session.id, token, payload.token))),
    invitations: () => own((id) => inquiry(Joining.listOwn(id))),
    acceptOwn: ({ params }) =>
      Effect.flatMap(CurrentUser, ({ session, token }) => operation(Joining.acceptOwn(session.id, token, params.id))),
    takeOver: ({ params }) =>
      Effect.flatMap(CurrentUser, ({ session, token }) => operation(Joining.takeOver(session.id, token, params.id))),
    declineOwn: ({ params }) => own((id) => operation(Joining.declineOwn(id, params.id))),
  }),
);

export const InvitationsLive = HttpApiBuilder.group(Api, "invitations", (handlers) =>
  handlers.handleAll({
    get: ({ query }) => inquiry(Invitations.view(query.token)),
    begin: ({ payload }) => Effect.flatMap(asStranger(operation(Joining.begin(payload.token))), keepUnderWay),
    answer: ({ payload }) =>
      Effect.gen(function* () {
        const { codes, token } = yield* asStranger(Joining.answer(yield* underWay, payload));
        yield* enter("customer", token);
        return codes;
      }),
    decline: ({ payload }) => asStranger(operation(Joining.decline(payload.token))),
    askAnew: ({ payload }) => asStranger(operation(Invitations.askAnew(payload.token))),
  }),
);

export const UsersLive = HttpApiBuilder.group(Api, "users", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Users.list(query)),
    get: ({ params }) => inquiry(Users.view(params.id)),
    edit: ({ params, payload }) => operation(Users.edit(params.id, payload)),
    remove: ({ params }) => operation(Users.remove(params.id)),
    sendReset: ({ params }) => operation(Effect.flatMap(Users.personOf(params.id), Credentials.sendReset)),
    comparePhonePin: ({ params, payload }) =>
      Effect.map(operation(PhonePins.compare(params.id, payload.pin)), (shown) => ({ shown })),
    sendPhoneCode: ({ params }) => operation(PhonePins.sendCode(params.id)),
    signInLog: ({ params }) => inquiry(Effect.flatMap(Users.personOf(params.id), SignInLog.recent)),
    sessions: ({ params }) =>
      inquiry(Effect.flatMap(Users.personOf(params.id), (person) => Sessions.list(person, null))),
    endSessions: ({ params }) =>
      operation(Effect.flatMap(Users.personOf(params.id), (person) => Sessions.endOthers(person, null))),
    endSession: ({ params }) =>
      operation(Effect.flatMap(Users.personOf(params.id), (person) => Sessions.endOne(person, params.sessionId))),
    removeSecondSteps: ({ params, payload }) =>
      Effect.flatMap(inquiry(Users.personOf(params.id)), (person) => Credentials.removeSecondSteps(person, payload)),
  }),
);
