/** Signs staff in to the panel of a server as the user of wsctl there, in place of this page. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Leave } from "#components/Leave";
import { ServerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class EnterServer extends UiHttpApi.CommandService<EnterServer>()("staff/EnterServer", {
  ...commands,
  group: "setup",
  endpoint: "enterServer",
}) {}

const EnterButton = Action.make("EnterButton", ServerId, {
  command: EnterServer,
  needs: "settings.panels",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Entered: { url: Schema.URLFromString } });

export const PanelEntrance = Html.component({
  name: "PanelEntrance",
  props: Schema.Struct({ id: ServerId }),
  model: Schema.Null,
  message: Message,
  reads: { texts: Texts },
})
  .make({
    init: () => null,
    update: { Entered: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) =>
      EnterButton(h, {
        props: { subject: h.props.id, label: h.reads.texts.setup.servers.enter },
        onEmit: { Done: ({ result }) => Message.Entered({ url: result }) },
      }),
  })
  .pipe(Component.provide([EnterServer.layer]));
