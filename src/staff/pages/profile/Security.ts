/** How an administrator signs in, and where they are signed in. */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { changing } from "#components/Everything";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Head } from "#components/Record";
import { Words } from "#components/Words";
import { SignInPart } from "#domain/Credentials";
import { hereAmong } from "#domain/Sessions";
import { adding, addition } from "#entrance/Passkeys";
import * as Entrance from "#entrance/Security";
import { make as makeSheets } from "#entrance/Sheets";

import { commands, StaffClient, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffSignIn";

class GetSignIn extends UiHttpApi.QueryService<GetSignIn>()("staff/GetSignIn", {
  ...queries,
  group,
  endpoint: "signIn",
}) {}
class ListOwnSessions extends UiHttpApi.QueryService<ListOwnSessions>()("staff/ListOwnSessions", {
  ...queries,
  group,
  endpoint: "sessions",
}) {}
class GetSignInLog extends UiHttpApi.QueryService<GetSignInLog>()("staff/GetSignInLog", {
  ...queries,
  group,
  endpoint: "signInLog",
}) {}
class ChangePassword extends UiHttpApi.CommandService<ChangePassword>()("staff/ChangePassword", {
  ...commands,
  group,
  endpoint: "changePassword",
}) {}
class ProposeTotp extends UiHttpApi.CommandService<ProposeTotp>()("staff/ProposeTotp", {
  ...commands,
  group,
  endpoint: "proposeTotp",
}) {}
class EnableTotp extends UiHttpApi.CommandService<EnableTotp>()("staff/EnableTotp", {
  ...commands,
  group,
  endpoint: "enableTotp",
}) {}
class DisableTotp extends UiHttpApi.CommandService<DisableTotp>()("staff/DisableTotp", {
  ...commands,
  group,
  endpoint: "disableTotp",
}) {}
class AddPasskey extends Command.Service<AddPasskey>()("staff/AddPasskey", {
  ...addition,
  ...changing,
}) {
  static readonly layer = this.toLayer(
    Effect.map(Effect.service(StaffClient), (client) => (args) => HttpApiClientError.wrap(adding(client[group])(args))),
  );
}
class RemovePasskey extends UiHttpApi.CommandService<RemovePasskey>()("staff/RemovePasskey", {
  ...commands,
  group,
  endpoint: "removePasskey",
}) {}
class ProposeCodes extends UiHttpApi.CommandService<ProposeCodes>()("staff/ProposeCodes", {
  ...commands,
  group,
  endpoint: "proposeCodes",
}) {}
class RenewCodes extends UiHttpApi.CommandService<RenewCodes>()("staff/RenewCodes", {
  ...commands,
  group,
  endpoint: "renewCodes",
}) {}
class RemovePassword extends UiHttpApi.CommandService<RemovePassword>()("staff/RemovePassword", {
  ...commands,
  group,
  endpoint: "removePassword",
}) {}
class EndSession extends UiHttpApi.CommandService<EndSession>()("staff/EndSession", {
  ...commands,
  group,
  endpoint: "endSession",
}) {}
class EndOtherSessions extends UiHttpApi.CommandService<EndOtherSessions>()("staff/EndOtherSessions", {
  ...commands,
  group,
  endpoint: "endOtherSessions",
}) {}
class ChooseNotice extends UiHttpApi.CommandService<ChooseNotice>()("staff/ChooseNotice", {
  ...commands,
  group,
  endpoint: "chooseSignInNotice",
}) {}

const Sheets = makeSheets({
  changePassword: ChangePassword,
  proposeTotp: ProposeTotp,
  enableTotp: EnableTotp,
  addPasskey: AddPasskey,
  proposeCodes: ProposeCodes,
  renewCodes: RenewCodes,
});
const Own = Entrance.make({
  removePassword: RemovePassword,
  disableTotp: DisableTotp,
  removePasskey: RemovePasskey,
  endSession: EndSession,
  endOtherSessions: EndOtherSessions,
  chooseNotice: ChooseNotice,
});

const Message = UiSchema.TaggedEnum({ Finished: {}, Opened: { part: SignInPart } });

const { Security: address } = Router.navigable(StaffRoute);
const hrefTo = (edit: SignInPart) => StaffRoute.Security.href({ search: { edit } });

export const Security = Html.component({
  name: "SecurityPage",
  props: Schema.Struct({ route: StaffRoute.subset(["Security"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    signIn: { query: GetSignIn, args: () => ({}) },
    sessions: { query: ListOwnSessions, args: () => ({}) },
    log: { query: GetSignInLog, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push().pipe(Command.asNoop)),
      Opened: ($, { part }) => $.run(address.push({ search: { edit: part } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const all = AsyncResult.all({ signIn: h.queries.signIn, sessions: h.queries.sessions, log: h.queries.log });
      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Loaded(h, words, all, ({ log, sessions, signIn }) =>
              h.div.class("stack stack-l").children(
                Head(h, { title: page.title(h.h1), about: signIn.email }),
                Entrance.Demand(
                  h,
                  words,
                  signIn,
                  visit.session?.needsSecondStep === true ? StaffRoute.Queue.href() : null,
                ),
                Sheets(h, {
                  props: {
                    signIn,
                    open: h.props.route.search.edit ?? null,
                    back: StaffRoute.Security.href(),
                    device: hereAmong(sessions),
                    company: visit.site.companyName,
                  },
                  onEmit: { Finished: () => Message.Finished() },
                }),
                Beside(
                  h,
                  [Own.Notices(h, words, signIn), Entrance.SignInLog(h, words, log)],
                  Own.Passkeys(h, words, signIn, hrefTo("passkey")),
                  Entrance.Ways(
                    h,
                    words,
                    Own.ways(h, words, signIn, hrefTo, (part) => Message.Opened({ part })),
                  ),
                  Own.Devices(h, words, sessions),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSignIn.layer,
      ListOwnSessions.layer,
      GetSignInLog.layer,
      ChangePassword.layer,
      RemovePassword.layer,
      ProposeTotp.layer,
      EnableTotp.layer,
      DisableTotp.layer,
      AddPasskey.layer,
      RemovePasskey.layer,
      ProposeCodes.layer,
      RenewCodes.layer,
      EndSession.layer,
      EndOtherSessions.layer,
      ChooseNotice.layer,
    ]),
  );
