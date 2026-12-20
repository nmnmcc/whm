/** The files that go with a message, such as the document of an invoice. */
import { Context, Effect } from "effect";

import type { Message } from "#domain/Message";

export interface Enclosure {
  readonly name: string;
  /** Its media type, such as `application/pdf`. */
  readonly type: string;
  readonly content: Uint8Array;
}

/** Makes the files of a message. Without a layer for it there are none. */
export const Enclosures = Context.Reference<(message: Message) => Effect.Effect<ReadonlyArray<Enclosure>>>(
  "wsctl/server/mail/Enclosures",
  { defaultValue: () => () => Effect.succeed([]) },
);
