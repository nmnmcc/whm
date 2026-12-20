/** What somebody has written with the marks of Markdown, as a part of a mail. */
import { Cause, Data, Effect, Schema, String } from "effect";
import { Html, HtmlServer } from "effect/ui/html";

import { Prose, Unlinked } from "#components/Prose";
import type { Notation, ReplyAuthor } from "#domain/Vocabulary";

/** A text as it was written, and as HTML that shows what its marks mean. */
export class Passage extends Data.Class<{ readonly text: string; readonly html: string }> {}

interface Written {
  readonly author: ReplyAuthor;
  readonly message: string;
  readonly notation: Notation;
}

/** A message as its page shows it. In what was written in a mail the marks mean nothing. */
export const passageOf = Effect.fn("Passage.passageOf")(function* ({ author, message, notation }: Written) {
  if (notation === "plain") return message;
  const Drawn = Html.component({ name: "Passage", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => (author === "staff" ? Prose(h, message) : Unlinked(h, message)),
  });
  const { failures, html } = yield* HtmlServer.renderToHtml(Drawn, {}, { static: true });
  yield* Effect.forEach(failures, ({ cause }) => Effect.die(Cause.squash(cause)), { discard: true });
  // It is the only comment there can be, and only means something to a page with a script.
  return new Passage({ text: message, html: String.replaceAll(/<!--.*?-->/g, "")(html) });
});
