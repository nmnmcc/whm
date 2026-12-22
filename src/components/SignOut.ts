import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component } from "effect/ui";

import { Realm } from "#domain/Access";

import * as Action from "./Action.ts";
import { Failure } from "./Failure.ts";
import { SharedClient } from "./SharedClient.ts";
import { forgetting } from "./Unsent.ts";

/** Ends the session. What somebody has written and not sent is gone then, as others may use the browser after them. */
export class End extends Command.Service<End>()("shared/End", {
  args: { realm: Realm },
  success: Schema.Void,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      const forget = yield* forgetting;
      return ({ realm }) =>
        entrance.signOut({ params: { realm } }).pipe(HttpApiClientError.wrap, Effect.andThen(forget));
    }),
  );
}

/** Whoever draws the button leaves the page then. */
export const SignOut = Action.make("SignOut", Realm, {
  command: End,
  args: (realm) => ({ realm }),
}).pipe(Component.provide(End.layer));
