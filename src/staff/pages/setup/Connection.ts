/** Whether wsctl gets into the panel of a server, found out while one looks, and what to look after if it does not. */
import { Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { Fingerprint, type ServerTrouble } from "#domain/Servers";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

/** Whoever puts something right at the panel sees here that it helped. */
class GetConnection extends UiHttpApi.QueryService<GetConnection>()("staff/GetConnection", {
  ...outside,
  group: "setup",
  endpoint: "serverConnection",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value.trouble === null ? undefined : "30 seconds",
}) {}

class TrustCertificate extends UiHttpApi.CommandService<TrustCertificate>()("staff/TrustCertificate", {
  ...commands,
  group: "setup",
  endpoint: "trustCertificate",
}) {}

const TrustButton = Action.make("TrustButton", Schema.Struct({ id: ServerId, certificate: Fingerprint }), {
  command: TrustCertificate,
  args: ({ certificate, id }) => ({ params: { id }, payload: { certificate } }),
});

/** What keeps wsctl out of a server, and what to look after. */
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
            h.p(trouble.reason === "Refused" ? own.checkUser : own.checkAddress),
            h.p(h.code(trouble.detail)),
          ]
        : [
            h.p.class("with-icon").children(Icon(h, "shield"), h.strong(own.untrusted(hostname))),
            h.p(own.compare),
            h.p(h.code(certificate)),
            h.p(own.changed),
          ]),
      ...after,
    );
};

export const Connection = Html.component({
  name: "Connection",
  props: Schema.Struct({
    id: ServerId,
    hostname: Schema.String,
    /** The certificate that staff trust, where its validity is not checked. */
    fingerprint: Schema.NullOr(Fingerprint),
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
      const { fingerprint, hostname, id } = h.props;
      const own = texts.setup.servers.connection;
      return h.div.attr("role", "status").children(
        AsyncResult.isInitial(h.queries.connection)
          ? h.p.class("notice").children(Icon(h, "plug"), h.span(own.waits))
          : Loaded(h, words, h.queries.connection, ({ trouble }) =>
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
                    h.p.class("small").children(own.again),
                  ),
            ),
      );
    },
  })
  .pipe(Component.provide([GetConnection.layer, TrustCertificate.layer]));
