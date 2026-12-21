/** What the registrar keeps for a domain has no effect while that uses other name servers. It can be led back from here. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { HostName } from "#domain/Text";

import * as Action from "../Action.ts";
import { told } from "../RegistrarClient.ts";
import { Words } from "../Words.ts";

class SetNameservers extends UiHttpApi.CommandService<SetNameservers>()("registrar/SetNameservers", {
  ...told,
  endpoint: "setNameservers",
}) {}

const OwnServersButton = Action.make("OwnServersButton", DomainId, {
  command: SetNameservers,
  needs: "services.commands",
  args: (id) => ({ params: { id }, payload: { nameservers: null } }),
});

export const OwnServers = Html.component({
  name: "OwnServers",
  props: Schema.Struct({ id: DomainId, name: HostName }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { format, messages } = h.reads.words;
      const { ownServers: own } = messages.registry;
      const { id, name } = h.props;
      return h.div.class("notice notice-warn row").children(
        h.p(own.missing),
        OwnServersButton(h, {
          props: {
            subject: id,
            label: own.use,
            doubt: { question: own.question(format.host(name)), consequence: own.consequence },
          },
        }),
      );
    },
  })
  .pipe(Component.provide(SetNameservers.layer));
