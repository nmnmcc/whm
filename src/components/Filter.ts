/** What narrows a list down. It is sent as the address of the page, so that the result can be linked and reloaded. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

/** The parts of a filter are named as in the search of the route. */
export const Filter = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  action: string,
  ...fields: C
) =>
  h.form
    .class("filter")
    .attrs({ method: "get", action, role: "search" })
    .children(...fields, h.button.class("button").attr("type", "submit").children(common.filter));

export const FilterText = <M>(
  h: Html.H<M>,
  { label, name, value }: { readonly label: string; readonly name: string; readonly value: string | undefined },
) =>
  h.label
    .key(name)
    .class("field")
    .children(h.span(label), h.input.attrs({ type: "search", name, value: value ?? "", autocomplete: "off" }));

export const FilterDay = <M>(
  h: Html.H<M>,
  { label, name, value }: { readonly label: string; readonly name: string; readonly value: string | undefined },
) =>
  h.label
    .key(name)
    .class("field")
    .children(h.span(label), h.input.attrs({ type: "date", name, value: value ?? "" }));

export const FilterChoice = <M, A extends string>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  {
    label,
    name,
    none = common.any,
    options,
    value,
  }: {
    readonly label: string;
    readonly name: string;
    readonly value: A | undefined;
    /** What is shown without a choice, if that is not everything. */
    readonly none?: string;
    readonly options: ReadonlyArray<{ readonly value: A; readonly label: string }>;
  },
) =>
  h.label
    .key(name)
    .class("field")
    .children(
      h.span(label),
      h.select.attr("name", name).children(
        h.option.attrs({ value: "", selected: value === undefined ? "" : undefined }).children(none),
        ...Array.map(options, (option) =>
          h.option
            .key(option.value)
            .attrs({ value: option.value, selected: option.value === value ? "" : undefined })
            .children(option.label),
        ),
      ),
    );

/** A part of the filter that came with the address, such as a customer, and stays as it is. */
export const FilterKept = <M>(h: Html.H<M>, name: string, value: string | undefined) =>
  value !== undefined && h.input.key(name).attrs({ type: "hidden", name, value });
