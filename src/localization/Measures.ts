/** How much there is of something, in words: what a package holds, and what was chosen for an option. */
import { Struct } from "effect";

import type { Measure } from "#domain/Packages";
import type { ChosenOption } from "#domain/Services";
import type { InEach } from "#domain/Translated";

import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";
import type { Words } from "./Words.ts";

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

type Wording = Pick<Words<Pick<Messages, "vocabulary">>, "format" | "messages" | "translate">;

/** A quantity with what it counts, such as 50 GB. Many options say that with their name alone. */
export const quantityText = (
  { format, messages, translate }: Wording,
  quantity: number,
  unit: InEach<string>,
): string => {
  const count = format.number(quantity);
  return Struct.keys(unit).length === 0 ? count : messages.vocabulary.measured(count, translate(unit));
};

/** What was chosen for an option. */
export const choiceText = (words: Wording, { kind, quantity, unit, value }: typeof ChosenOption.Type): string =>
  kind === "quantity" ? quantityText(words, quantity, unit) : words.translate(value);
