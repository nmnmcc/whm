/** What a customer and the operator have written to each other about a quote, the first message first. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { QuoteFileId } from "#domain/Ids";
import type { QuoteMessageView, QuoteWish } from "#domain/Quotes";

import { Attached } from "./Attached.ts";
import { Prose, Unlinked } from "./Prose.ts";
import { Facts, Moment } from "./Show.ts";
import type { Wording } from "./Words.ts";

const Wished = <M>(h: Html.H<M>, { format, messages }: Wording, wish: QuoteWish) => {
  const { document, vocabulary } = messages;
  return h.div.class("stack").children(
    h.p(vocabulary.quoteWish[wish._tag]),
    wish._tag === "Change" &&
      Facts(h, [
        [document.description, wish.description],
        [document.quantity, format.number(wish.quantity)],
        [document.day, wish.on === null ? null : format.day(wish.on)],
      ]),
  );
};

export const QuoteMessages = <M>(
  h: Html.H<M>,
  words: Wording,
  written: ReadonlyArray<QuoteMessageView>,
  {
    href,
    isStaff: isReaderStaff,
    operator,
  }: {
    /** Where a file can be had. */
    readonly href: (file: QuoteFileId) => string;
    /** Whether staff read it, whose own side is that of the operator. */
    readonly isStaff: boolean;
    /** Who has written what is of nobody any more. */
    readonly operator: string;
  },
) =>
  h.div.attrs({ role: "log", "aria-label": words.messages.common.conversation.label }).children(
    h.ol.class("conversation").children(
      ...Array.map(written, ({ createdAt, files, id, isStaff, message, name, wish }) =>
        h.li
          .key(id)
          .class(isStaff === isReaderStaff ? "message message-own" : "message")
          .children(
            h.div
              .class("row-apart")
              .children(h.strong(name ?? operator), h.span.class("faint small").children(Moment(h, words, createdAt))),
            wish !== null && Wished(h, words, wish),
            message !== "" && (isStaff ? Prose(h, message) : Unlinked(h, message)),
            Attached(h, words, files, href),
          ),
      ),
    ),
  );
