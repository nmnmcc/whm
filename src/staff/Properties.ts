/** What a record is filed under, beside it. What is chosen there holds at once. */
import { Array, Option, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import type { Wording } from "#components/Words";

/** The key of the choice of none, as an empty one would stand for a choice that was not made yet. */
const nothing = "-";

/** One of them that is chosen from a list. */
export const Property = <M, A extends string | null>(
  h: Html.H<M>,
  words: Wording,
  {
    label,
    name,
    onChosen,
    options,
    value,
  }: {
    readonly name: string;
    readonly label: string;
    readonly value: A;
    readonly options: ReadonlyArray<{ readonly value: A; readonly label: string }>;
    readonly onChosen: (value: A) => M;
  },
) =>
  SelectField(h, words, {
    id: h.id(name),
    name,
    label,
    isRequired: true,
    options: Array.map(options, (option) => ({ value: option.value ?? nothing, label: option.label })),
    value: value ?? nothing,
    onPick: (picked) =>
      pipe(
        Array.findFirst(options, (option) => (option.value ?? nothing) === picked),
        Option.map((option) => onChosen(option.value)),
        Option.getOrUndefined,
      ),
  });
