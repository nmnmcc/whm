/** A secret that people see when they ask for it. It is gone as soon as they leave the page. */
import { Redacted, Schema, Struct } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Need } from "#domain/Permission";

import * as Action from "./Action.ts";
import { Look } from "./Button.ts";
import { Copyable } from "./Copyable.ts";
import { Doubt } from "./Doubt.ts";
import type * as Form from "./Form.ts";
import { Rights } from "./Rights.ts";

/** Makes it for a call that answers with the secret, or with nothing if it goes another way. */
export const make = <Id, IdCode, Args, Sent, R>(
  name: string,
  id: Schema.Codec<Id, IdCode>,
  {
    args,
    command,
    needs,
    secretOf,
  }: {
    readonly command: Form.Sender<Args, Sent, R>;
    readonly args: (id: Id) => Args;
    readonly secretOf: (sent: Sent) => Redacted.Redacted | null;
    /** What it needs to see it, if that is not what is usual on the page. */
    readonly needs?: Need | undefined;
  },
) => {
  const Button = Action.make(`${name}Button`, id, { command, args, needs });
  const Message = UiSchema.TaggedEnum({ Answered: { secret: Schema.NullOr(Schema.Redacted(Schema.String)) } });

  return Html.component({
    name,
    props: Schema.Struct({
      id,
      label: Schema.String,
      hint: Schema.optionalKey(Schema.String),
      /** How much its button stands out. Usually it is one of several things on a page. */
      look: Schema.optionalKey(Look),
      /** What is said if the answer is nothing. */
      nothing: Schema.optionalKey(Schema.String),
      /** What is asked before, where asking makes a new secret and the old one is lost. */
      doubt: Schema.optionalKey(Doubt),
      /** What it opens, for whoever has to show again who they are. */
      object: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({ answer: Schema.optionalKey(Schema.NullOr(Schema.Redacted(Schema.String))) }),
    message: Message,
    reads: { rights: Rights },
  }).make({
    init: () => ({}),
    update: { Answered: (_, { secret }) => ({ answer: secret }) },
    view: (h, { answer }) =>
      h.div.attr("role", "status").children(
        answer === undefined
          ? h.div.class("stack").children(
              Button(h, {
                props: {
                  subject: h.props.id,
                  label: h.props.label,
                  look: "text",
                  ...Struct.pick(h.props, ["doubt", "look", "object"]),
                },
                onEmit: { Done: ({ result }) => Message.Answered({ secret: secretOf(result) }) },
              }),
              h.props.hint !== undefined &&
                h.reads.rights.may(needs) &&
                h.p.class("faint small").children(h.props.hint),
            )
          : answer === null
            ? h.props.nothing
            : h.code(Copyable(h, { props: { text: Redacted.value(answer) } })),
      ),
  });
};
