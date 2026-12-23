/** Radio buttons below each other, each with a line about what it stands for if its name does not say it all. */
import { Radio } from "@nmnmcc/material/Radio";
import { Array } from "effect";
import type { Html } from "effect/ui/html";
import { RadioGroup } from "effect/ui/kit";

export const RadioColumn = <M>(
  h: Html.H<M>,
  {
    hasProblem,
    isRequired,
    label: name,
    onPick,
    options,
    value: chosen,
  }: {
    readonly label: string;
    readonly options: ReadonlyArray<{ readonly value: string; readonly label: string; readonly about?: string }>;
    readonly value: string | null;
    readonly isRequired: boolean;
    readonly hasProblem: boolean;
    readonly onPick: (value: string) => M | undefined;
  },
) =>
  RadioGroup(h, {
    props: {
      value: chosen,
      items: Array.map(options, ({ value }) => ({ value })),
      required: isRequired,
      invalid: hasProblem,
    },
    onEmit: { Picked: ({ value }) => onPick(value) },
    view: (group) =>
      group.root(h.div.class("md-radio-group md-radio-group--vertical").attr("aria-label", name)).children(
        ...Array.map(options, ({ about = "", label, value }) =>
          h.label
            .key(value)
            .class("md-radio-field")
            .children(
              Radio(h, group, { value }),
              h.span
                .class("md-radio-field__label")
                .children(label, about !== "" && h.span.class("group-hint").children(about)),
            ),
        ),
      ),
  });
