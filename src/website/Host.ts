/** A host for files on this machine, which serves them below a path as GitHub Pages does. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect listens on a server of Node's.
import { createServer } from "node:http";

import { NodeHttpServer } from "@effect/platform-node";
import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpStaticServer } from "effect/http";

export class Host extends Context.Service<Host, { readonly url: string }>()("wsctl/website/Host") {
  static readonly layer = (root: string, prefix: `/${string}`) =>
    Layer.effect(
      this,
      Effect.map(HttpServer.HttpServer, ({ address }) =>
        Host.of({ url: `${HttpServer.formatAddress(address)}${prefix}` }),
      ),
    ).pipe(
      Layer.provideMerge(HttpRouter.serve(HttpStaticServer.layer({ root, prefix }), { disableLogger: true })),
      Layer.provide(NodeHttpServer.layer(() => createServer(), { port: 0, host: "127.0.0.1" })),
    );
}
