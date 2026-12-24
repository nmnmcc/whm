/** Where the interface of a panel answers. */
import { clientFor, type Http } from "../Http.ts";
import type { Reached } from "../Panel.ts";

/** The client for a server, and the beginning of its addresses, without a slash at the end. */
export const endpoint = (http: Http["Service"], server: Reached) => ({
  client: clientFor(http, server),
  base: `https://${server.hostname}:${server.port}`,
});
