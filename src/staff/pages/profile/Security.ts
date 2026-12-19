/** How an administrator signs in. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import * as Entrance from "#entrance/Security";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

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

const Protection = Entrance.make({
  changePassword: ChangePassword,
  proposeTotp: ProposeTotp,
  enableTotp: EnableTotp,
  disableTotp: DisableTotp,
});

export const Security = Html.component({
  name: "SecurityPage",
  props: Schema.Struct({ route: StaffRoute.subset(["Security"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { signIn: { query: GetSignIn, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.Security },
        view: (page) =>
          h.section.class("narrow stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.signIn, ({ email, hasTotp }) =>
              h.div
                .class("stack-l stack")
                .children(
                  Facts(h, [[words.messages.entrance.signIn.email, email]]),
                  Protection(h, { props: { hasTotp } }),
                ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([GetSignIn.layer, ChangePassword.layer, ProposeTotp.layer, EnableTotp.layer, DisableTotp.layer]),
  );
