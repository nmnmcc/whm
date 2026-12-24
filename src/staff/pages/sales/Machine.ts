/**
 * What staff can do to the virtual machine of a service: start it, shut it
 * down, restart and reinstall it. Reinstalling deletes everything on it, so it
 * is asked for once more.
 */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { MachineAction } from "#domain/Modules";

import { commands } from "../../Client.ts";

class ActOnMachine extends UiHttpApi.CommandService<ActOnMachine>()("staff/ActOnMachine", {
  ...commands,
  group: "staffServices",
  endpoint: "act",
}) {}

const ActButton = Action.make("ActButton", Schema.Struct({ id: ServiceId, action: MachineAction }), {
  command: ActOnMachine,
  needs: "services.commands",
  args: (params) => ({ params }),
});

export const Machine = Html.component({
  name: "Machine",
  props: Schema.Struct({
    id: ServiceId,
    /** What the service is called, where reinstalling is asked for once more. */
    title: Schema.String,
    actions: Schema.Array(MachineAction),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { machine, vocabulary } = h.reads.words.messages;
      const { actions, id, title } = h.props;
      return Part(
        h,
        { title: machine.title },
        h.div.class("row").children(
          ...Array.map(actions, (action) =>
            ActButton(h, {
              key: action,
              props: {
                subject: { id, action },
                label: vocabulary.machineAction[action],
                success: vocabulary.machineActed[action],
                ...(action === "reinstall"
                  ? {
                      look: "bad",
                      doubt: { question: machine.reinstallQuestion(title), consequence: machine.reinstallConsequence },
                    }
                  : {}),
              },
            }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(ActOnMachine.layer));
