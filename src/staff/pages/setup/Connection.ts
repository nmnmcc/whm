/** Whether wsctl gets into the panel of a server, found out while one looks, and what to look after if it does not. */
import { Icon } from "@nmnmcc/material/Icon";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import type { ServerTrouble } from "#domain/Servers";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { outside } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

/** Whoever puts something right at the panel sees here that it helped. */
class GetConnection extends UiHttpApi.QueryService<GetConnection>()("staff/GetConnection", {
  ...outside,
  group: "setup",
  endpoint: "serverConnection",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && result.value.trouble === null ? undefined : "30 seconds",
}) {}

/** What keeps wsctl out of a server, and what to look after. */
export const Trouble = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  hostname: string,
  trouble: ServerTrouble,
  ...after: C
) => {
  const own = setup.servers.connection;
  return h.div
    .class("notice notice-bad stack")
    .children(
      h.p
        .class("with-icon")
        .children(Icon(h, "error"), h.strong(trouble.reason === "Refused" ? own.refused : own.silent(hostname))),
      h.p(trouble.reason === "Refused" ? own.checkUser : own.checkAddress),
      h.p(h.code(trouble.detail)),
      ...after,
    );
};

export const Connection = Html.component({
  name: "Connection",
  props: Schema.Struct({ id: ServerId, hostname: Schema.String }),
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
      const own = texts.setup.servers.connection;
      return h.div
        .attr("role", "status")
        .children(
          AsyncResult.isInitial(h.queries.connection)
            ? h.p.class("notice").children(Icon(h, "cable"), h.span(own.waits))
            : Loaded(h, words, h.queries.connection, ({ trouble }) =>
                trouble === null
                  ? h.p.class("notice notice-good").children(Icon(h, "check_circle"), h.span(own.works))
                  : Trouble(h, texts, h.props.hostname, trouble, h.p.class("small").children(own.again)),
              ),
        );
    },
  })
  .pipe(Component.provide(GetConnection.layer));
