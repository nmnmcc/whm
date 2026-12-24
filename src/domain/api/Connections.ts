/** The connections with other systems, whatever kind they are of. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountConnection, Connection, ConnectionTrial, ConnectionView } from "../Connections.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AccountInput, AccountKind, ModuleName, SecretInput } from "../Modules.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];

/** An account of the operator, by the kind and the name of the module of a plugin that speaks to it. */
const account = { kind: AccountKind, name: ModuleName };

export class ConnectionsApi extends HttpApiGroup.make("connections")
  .add(
    /**
     * Every connection that is set up, with how it went in the last days. Those that do not work come first. A card
     * that is declined or a name that is taken is an answer, so it does not count against a connection.
     */
    HttpApiEndpoint.get("list", "/connections", { success: Schema.Array(ConnectionView), error }),
    /**
     * An account at a payment provider, a registrar, a tax authority or an access point: what it has to be told, what
     * is stored, and how it went in the last days. Its secrets are only named, with who has entered them and when.
     */
    HttpApiEndpoint.get("account", "/connections/:kind/:name", {
      params: account,
      success: AccountConnection,
      error,
    }),
    /**
     * Sets up an account, or changes it. Its secrets are sealed, and no answer has them. One that is left out stays,
     * but has to be given again if an address to which it goes changes. An account that is to be used is only saved if
     * it works.
     */
    HttpApiEndpoint.put("saveAccount", "/connections/:kind/:name", { params: account, payload: AccountInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /**
     * Replaces one secret, such as a key that ends. If the account is in use, the new one is only taken if it works.
     * Notices of payment that were signed with the former one can still be taken for a while.
     */
    HttpApiEndpoint.put("replaceSecret", "/connections/:kind/:name/secrets/:setting", {
      params: { ...account, setting: Schema.String },
      payload: SecretInput,
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /**
     * Tests a connection as it is stored, whether it is on or off. A mail account that sends writes a mail to whoever
     * asks, a hook is told of an event that is only a test, and the others are asked for something that changes nothing.
     */
    HttpApiEndpoint.post("test", "/connection-tests", {
      payload: Connection,
      success: ConnectionTrial,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /**
     * Tests all connections that are on, as the daily work does too. Nobody gets a mail or a message by it, so hooks
     * are left out: whether they work is seen by what they send. Answers how many were tested.
     */
    HttpApiEndpoint.post("testAll", "/connection-tests/all", { success: Schema.Int, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
