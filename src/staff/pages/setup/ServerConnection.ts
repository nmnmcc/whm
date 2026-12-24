/** Whether wsctl gets into the panel of a server, found out while one looks, and what to look after if it does not. */
import { Effect, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { Fingerprint, type ServerTrouble } from "#domain/Servers";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

/** Whoever puts something right at the panel sees here that it helped. */
class GetConnection extends UiHttpApi.QueryService<GetConnection>()("staff/GetServerConnection", {
  ...outside,
  group: "setup",
  endpoint: "serverConnection",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value.trouble === null ? undefined : "30 seconds",
}) {}

/** Asks again at once. */
class AskAgain extends Command.Service<AskAgain>()("staff/AskServerAgain", {
  invalidates: () => [GetConnection],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

class TrustCertificate extends UiHttpApi.CommandService<TrustCertificate>()("staff/TrustCertificate", {
  ...commands,
  group: "setup",
  endpoint: "trustCertificate",
}) {}

const TrustButton = Action.make("TrustButton", Schema.Struct({ id: ServerId, certificate: Fingerprint }), {
  command: TrustCertificate,
  args: ({ certificate, id }) => ({ params: { id }, payload: { certificate } }),
});

/** Whether the panel lets wsctl in, in a word, with a button that finds it out anew. */
export const ConnectionState = Html.component({
  name: "ConnectionState",
  props: Schema.Struct({ id: ServerId }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Asked: {} }),
  reads: { texts: Texts },
  queries: { connection: { query: GetConnection, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: { Asked: ($) => $.run(AskAgain.make({}).pipe(Command.asNoop)) },
    view: (h) => {
      const { connections, setup } = h.reads.texts;
      const own = setup.servers;
      const { connection } = h.queries;
      return h.div
        .class("row")
        .children(
          h.div
            .attr("role", "status")
            .children(
              AsyncResult.isWaiting(connection) || !AsyncResult.isSuccess(connection)
                ? Status(h, "quiet", own.connection.waits)
                : connection.value.trouble === null
                  ? Status(h, "good", own.connection.works)
                  : Status(h, "bad", own.trial.bad),
            ),
          Button(h, { label: connections.test, look: "text", onPress: { _tag: "Asked" } }),
        );
    },
  })
  .pipe(Component.provide([GetConnection.layer, AskAgain.layer]));

/** What keeps wsctl out of a server. */
export const Trouble = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  hostname: string,
  trouble: ServerTrouble,
  ...after: C
) => {
  const own = setup.servers.connection;
  const { certificate } = trouble;
  return h.div
    .class("notice notice-bad stack")
    .children(
      ...(Predicate.isNull(certificate)
        ? [
            h.p
              .class("with-icon")
              .children(
                Icon(h, "warning"),
                h.strong(trouble.reason === "Refused" ? own.refused : own.silent(hostname)),
              ),
            h.p(h.code(trouble.detail)),
          ]
        : [
            h.p.class("with-icon").children(Icon(h, "shield"), h.strong(own.untrusted(hostname))),
            h.p(own.compare),
            h.p(h.code(certificate)),
          ]),
      ...after,
    );
};

export const ServerConnection = Html.component({
  name: "ServerConnection",
  props: Schema.Struct({
    id: ServerId,
    hostname: Schema.String,
    /** The certificate that staff trust, where its validity is not checked. */
    fingerprint: Schema.optionalKey(Schema.NullOr(Fingerprint)),
    /** Where the page says elsewhere whether it works, only what keeps wsctl out is told. */
    isBrief: Schema.optionalKey(Schema.Boolean),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { connection: { query: GetConnection, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { fingerprint = null, hostname, id, isBrief = false } = h.props;
      const own = texts.setup.servers.connection;
      const { connection } = h.queries;
      const isWell = AsyncResult.isSuccess(connection) && connection.value.trouble === null;
      if (isBrief && (isWell || AsyncResult.isInitial(connection))) return h.div.attr("role", "status");
      return h.div.attr("role", "status").children(
        AsyncResult.isInitial(connection)
          ? h.p.class("notice").children(Icon(h, "plug"), h.span(own.waits))
          : Loaded(h, words, connection, ({ trouble }) =>
              trouble === null
                ? h.div
                    .class("notice notice-good stack")
                    .children(
                      h.p.class("with-icon").children(Icon(h, "check"), h.span(own.works)),
                      fingerprint !== null && h.p.class("small").children(own.trusted, " ", h.code(fingerprint)),
                    )
                : Trouble(
                    h,
                    texts,
                    hostname,
                    trouble,
                    trouble.certificate !== null &&
                      TrustButton(h, {
                        props: {
                          subject: { id, certificate: trouble.certificate },
                          label: own.trust,
                          look: "main",
                        },
                      }),
                  ),
            ),
      );
    },
  })
  .pipe(Component.provide([GetConnection.layer, TrustCertificate.layer]));
