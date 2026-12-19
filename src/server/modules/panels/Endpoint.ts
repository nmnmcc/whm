/** Where the interface of a panel answers. */
import type { Http } from "../Http.ts";
import type { Server } from "../Panel.ts";

/** The client for a server, and the beginning of its addresses, without a slash at the end. */
export const endpoint = (http: Http["Service"], server: Server, usualPort: number) => ({
  client: server.verified ? http.verifying : http.trusting,
  base: `https://${server.hostname}:${server.port ?? usualPort}`,
});
