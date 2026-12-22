/** What cannot be taken back is asked for once more before. */
import { Button } from "@nmnmcc/material/Button";
import { Dialog } from "@nmnmcc/material/Dialog";
import { Schema, String } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

/** What people are asked before it is done, and what follows from it. */
export const Doubt = Schema.Struct({ question: Schema.String, consequence: Schema.String });
export type Doubt = typeof Doubt.Type;

/** What the way back is called. Beside something that cancels an order or a service, nobody would know which of both does that. */
export const wayBack = ({ back, cancel }: Wording["messages"]["common"], label: string): string =>
  String.includes(cancel)(label) ? back : cancel;

/** The question in front of the page. The focus is on the way back, as someone who presses twice should lose nothing. */
export const Doubting = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  {
    doubt: { consequence, question },
    isBad,
    isOpen,
    label,
    onClosed,
    onConfirmed,
  }: {
    readonly doubt: Doubt;
    readonly isOpen: boolean;
    /** Whether it destroys something. */
    readonly isBad: boolean;
    /** What it does, in the words of the button that asked for it. */
    readonly label: string;
    readonly onClosed: M;
    readonly onConfirmed: M;
  },
) =>
  Dialog(h, {
    props: { open: isOpen, alert: true, headline: question, supportingText: consequence },
    slots: {
      content: [],
      actions: [
        Button(h, { label: wayBack(common, label), color: "text", onPress: onClosed }).attr("autofocus", ""),
        h.span.class(isBad ? "danger" : "as-is").children(Button(h, { label, color: "text", onPress: onConfirmed })),
      ],
    },
    onEmit: { RequestedClose: () => onClosed, Settled: () => undefined },
  });
