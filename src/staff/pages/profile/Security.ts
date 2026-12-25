/** How an administrator signs in. */
import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { changing } from "#components/Everything";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { adding, addition } from "#entrance/Passkeys";
import * as Entrance from "#entrance/Security";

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
class RenewCodes extends UiHttpApi.CommandService<RenewCodes>()("staff/RenewCodes", {
  ...commands,
  group,
  endpoint: "renewCodes",
}) {}

const Protection = Entrance.make({
  changePassword: ChangePassword,
  proposeTotp: ProposeTotp,
  enableTotp: EnableTotp,
  disableTotp: DisableTotp,
  addPasskey: AddPasskey,
  removePasskey: RemovePasskey,
  renewCodes: RenewCodes,
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Security: address } = Router.navigable(StaffRoute);

export const Security = Html.component({
  name: "SecurityPage",
  props: Schema.Struct({ route: StaffRoute.subset(["Security"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { signIn: { query: GetSignIn, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.signIn, (signIn) =>
              h.div.class("stack").children(
                Entrance.Demand(h, words, signIn),
                Facts(h, [[words.messages.entrance.signIn.email, signIn.email]]),
                Protection(h, {
                  props: {
                    signIn,
                    company: visit.site.companyName,
                    open: h.props.route.search.edit ?? null,
                    links: Entrance.linksBy((edit) => StaffRoute.Security.href({ search: { edit } })),
                    back: StaffRoute.Security.href(),
                    onward: visit.session?.needsSecondStep === true ? StaffRoute.Queue.href() : null,
                  },
                  onEmit: { Finished: () => Message.Finished() },
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSignIn.layer,
      ChangePassword.layer,
      ProposeTotp.layer,
      EnableTotp.layer,
      DisableTotp.layer,
      AddPasskey.layer,
      RemovePasskey.layer,
      RenewCodes.layer,
    ]),
  );
