/**
 * What can be done to a virtual machine: start it, shut it down, restart and
 * reinstall it. Reinstalling deletes everything on it, so it is asked for once
 * more. Each side sends the actions with a command of its own.
 */
import { Array, Schema } from "effect";
import { Html } from "effect/ui/html";

import { ServiceId } from "#domain/Ids";
import { MachineAction } from "#domain/Modules";

import * as Action from "./Action.ts";
import type { Sender } from "./Form.ts";
import { Words } from "./Words.ts";

interface Acting {
  readonly params: { readonly id: ServiceId; readonly action: MachineAction };
}

export const make = <Sent, R>(command: Sender<Acting, Sent, R>) => {
  const ActButton = Action.make("ActButton", Schema.Struct({ id: ServiceId, action: MachineAction }), {
    command,
    // Of staff; customers are offered only what the operator allows them.
    needs: "services.commands",
    args: (params) => ({ params }),
  });
  return Html.component({
    name: "Machine",
    props: Schema.Struct({
      id: ServiceId,
      /** What the service is called, where reinstalling is asked for once more. */
      title: Schema.String,
      /** Those that the reader may do. */
      actions: Schema.Array(MachineAction),
    }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { machine, vocabulary } = h.reads.words.messages;
      const { actions, id, title } = h.props;
      return h.section.class("stack").children(
        h.h3(machine.title),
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
  });
};
