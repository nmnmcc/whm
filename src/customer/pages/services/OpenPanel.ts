/** The way into the control panel of a service with one press: to its first page, or directly to a part of it. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Look } from "#components/Button";
import { Leave } from "#components/Leave";
import { ServiceId } from "#domain/Ids";
import { Shortcut } from "#domain/Modules";

import { commands } from "../../Client.ts";

class SignInToPanel extends UiHttpApi.CommandService<SignInToPanel>()("customer/SignInToPanel", {
  ...commands,
  group: "services",
  endpoint: "signIn",
  invalidates: () => [],
}) {}

/** Asks the panel for an address at which one is signed in. */
const SignInButton = Action.make("SignInButton", Schema.Struct({ id: ServiceId, to: Schema.NullOr(Shortcut) }), {
  command: SignInToPanel,
  args: ({ id, to }) => ({ params: { id }, query: to === null ? {} : { to } }),
});

const Opened = UiSchema.TaggedEnum({ SignedIn: { url: Schema.URL } });

export const OpenPanel = Html.component({
  name: "OpenPanel",
  props: Schema.Struct({ id: ServiceId, to: Schema.NullOr(Shortcut), label: Schema.String, look: Look }),
  model: Schema.Null,
  message: Opened,
})
  .make({
    init: () => null,
    update: { SignedIn: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { id, label, look, to } = h.props;
      return SignInButton(h, {
        props: { subject: { id, to }, label, look },
        onEmit: { Done: ({ result }) => Opened.SignedIn({ url: result }) },
      });
    },
  })
  .pipe(Component.provide(SignInToPanel.layer));
