/** One of few, each in a box of its own with what it costs at its end. The one that is chosen has a bar before it. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

export interface Boxed<A extends string> {
  readonly value: A;
  readonly label: string;
  /** The language of its name, if that is not the one of the page. */
  readonly lang?: string | undefined;
  /** What else there is to say of it, line by line. */
  readonly about?: ReadonlyArray<string>;
  readonly end?: string;
}

export const RadioBoxes = <M, A extends string>(
  h: Html.H<M>,
  {
    isPaired = false,
    label,
    name,
    onPick,
    options,
    value,
  }: {
    /** What is chosen, which is said to those who do not see what stands beside it. */
    readonly label: string;
    readonly name: string;
    readonly options: ReadonlyArray<Boxed<A>>;
    readonly value: A;
    readonly onPick: (value: A) => M;
    /** Whether two of them stand side by side where there is room, as they are short. */
    readonly isPaired?: boolean;
  },
) =>
  h.div
    .class("radio-boxes", isPaired && "radio-boxes-paired")
    .attrs({ role: "radiogroup", "aria-label": label })
    .children(
      ...Array.map(options, ({ about = [], end = "", label: called, lang, value: own }) =>
        h.label
          .key(own)
          .class("check")
          .children(
            h.input
              .attrs({ type: "radio", name, value: own })
              .checked(own === value)
              .on("change", () => onPick(own)),
            h.span
              .class("check-text")
              .children(
                h.span.attr("lang", lang).children(called),
                ...Array.map(about, (line, index) => h.span.key(`${index}`).class("field-hint").children(line)),
              ),
            end !== "" && h.span.class("check-end").children(end),
          ),
      ),
    );
