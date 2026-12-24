import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";

/** Between one way to do something and the others. */
export const Or = <M>(h: Html.H<M>, { messages }: Pick<Wording, "messages">) =>
  h.p.class("or").children(messages.entrance.signIn.or);
