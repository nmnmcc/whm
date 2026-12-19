import { Component, UiHttpApi } from "effect/ui";

import { Realm } from "#domain/Access";

import * as Action from "./Action.ts";
import { shared } from "./SharedClient.ts";

class End extends UiHttpApi.CommandService<End>()("shared/End", {
  ...shared,
  group: "entrance",
  endpoint: "signOut",
}) {}

/** Ends the session. Whoever draws the button leaves the page then. */
export const SignOut = Action.make("SignOut", Realm, {
  command: End,
  args: (realm) => ({ params: { realm } }),
}).pipe(Component.provide(End.layer));
