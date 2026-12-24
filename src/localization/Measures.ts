/** How much of something a package holds, in words: a size, a number, or that it has no limit. */
import type { Measure } from "#domain/Packages";

import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";

const megabytes = {
  disk: true,
  traffic: true,
  websites: false,
  mailboxes: false,
  databases: false,
} as const satisfies Record<Measure, boolean>;

export const limitText = (
  { format, messages }: { readonly format: Format; readonly messages: Pick<Messages, "vocabulary"> },
  measure: Measure,
  most: number | null,
): string =>
  most === null
    ? messages.vocabulary.unlimited
    : megabytes[measure]
      ? format.fileSize(most * 2 ** 20)
      : format.number(most);
