/** The way into the control panel of a service with one press: to its first page, or directly to a part of it. */
import { Redacted, Schema } from "effect";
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

class SignInAsGuest extends UiHttpApi.CommandService<SignInAsGuest>()("customer/SignInAsGuest", {
  ...commands,
  group: "passes",
  endpoint: "signIn",
  invalidates: () => [],
}) {}

/** By what somebody gets in: as whoever has the service, or by what is in the link of a pass for it. */
export const Entrance = Schema.Union([Schema.Struct({ id: ServiceId }), Schema.Struct({ token: Schema.String })]);
export type Entrance = typeof Entrance.Type;

const to = Schema.NullOr(Shortcut);
const wanted = (part: Shortcut | null) => (part === null ? {} : { to: part });

/** Asks the panel for an address at which one is signed in. */
const SignInButton = Action.make("SignInButton", Schema.Struct({ id: ServiceId, to }), {
  command: SignInToPanel,
  args: (subject) => ({ params: { id: subject.id }, query: wanted(subject.to) }),
});
/** The same for somebody who has a pass for it, by what is in their link. */
const GuestButton = Action.make("GuestButton", Schema.Struct({ token: Schema.String, to }), {
  command: SignInAsGuest,
  args: (subject) => ({ params: { token: Redacted.make(subject.token) }, query: wanted(subject.to) }),
});

const Opened = UiSchema.TaggedEnum({ SignedIn: { url: Schema.URL } });

export const OpenPanel = Html.component({
  name: "OpenPanel",
  props: Schema.Struct({
    entrance: Entrance,
    to,
    label: Schema.String,
    look: Look,
  }),
  model: Schema.Null,
  message: Opened,
})
  .make({
    init: () => null,
    update: { SignedIn: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { entrance, label, look, to: part } = h.props;
      const onEmit = { Done: ({ result }: { readonly result: URL }) => Opened.SignedIn({ url: result }) };
      return "id" in entrance
        ? SignInButton(h, { props: { subject: { ...entrance, to: part }, label, look }, onEmit })
        : GuestButton(h, { props: { subject: { ...entrance, to: part }, label, look }, onEmit });
    },
  })
  .pipe(Component.provide([SignInToPanel.layer, SignInAsGuest.layer]));
