/** The connections with other systems, whatever kind they are of. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Connection, ConnectionTrial, ConnectionView } from "../Connections.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];

export class ConnectionsApi extends HttpApiGroup.make("connections")
  .add(
    /**
     * Every connection that is set up, with how it went in the last days. Those that do not work come first. A card
     * that is declined or a name that is taken is an answer, so it does not count against a connection.
     */
    HttpApiEndpoint.get("list", "/connections", { success: Schema.Array(ConnectionView), error }),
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
