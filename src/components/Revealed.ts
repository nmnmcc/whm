/** A secret that people see when they ask for it. It is gone as soon as they leave the page. */
import { Redacted, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "./Action.ts";
import { Copyable } from "./Copyable.ts";
import type * as Form from "./Form.ts";

/** Makes it for a call that answers with the secret, or with nothing if it goes another way. */
export const make = <Id, IdCode, Args, Sent, R>(
  name: string,
  id: Schema.Codec<Id, IdCode>,
  {
    args,
    command,
    secretOf,
  }: {
    readonly command: Form.Sender<Args, Sent, R>;
    readonly args: (id: Id) => Args;
    readonly secretOf: (sent: Sent) => Redacted.Redacted | null;
  },
) => {
  const Button = Action.make(`${name}Button`, id, { command, args });
  const Message = UiSchema.TaggedEnum({ Answered: { secret: Schema.NullOr(Schema.Redacted(Schema.String)) } });

  return Html.component({
    name,
    props: Schema.Struct({
      id,
      label: Schema.String,
      hint: Schema.String,
      /** What is said if the answer is nothing. */
      nothing: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({ answer: Schema.optionalKey(Schema.NullOr(Schema.Redacted(Schema.String))) }),
    message: Message,
  }).make({
    init: () => ({}),
    update: { Answered: (_, { secret }) => ({ answer: secret }) },
    view: (h, { answer }) =>
      h.div.attr("role", "status").children(
        answer === undefined
          ? h.div.class("stack").children(
              Button(h, {
                props: { subject: h.props.id, label: h.props.label, look: "plain" },
                onEmit: { Done: ({ result }) => Message.Answered({ secret: secretOf(result) }) },
              }),
              h.p.class("faint small").children(h.props.hint),
            )
          : answer === null
            ? h.props.nothing
            : h.code(Copyable(h, { props: { text: Redacted.value(answer) } })),
      ),
  });
};
