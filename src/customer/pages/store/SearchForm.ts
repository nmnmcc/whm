/** The field for the name that someone would like to have. It also works before the script runs. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import type { StoreTexts } from "./Shelf.ts";

export const SearchForm = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { domain }: StoreTexts,
  {
    category,
    name = "",
    problem,
  }: {
    readonly name?: string | undefined;
    /** The category that the extensions were narrowed down to before. */
    readonly category?: string | undefined;
    /** What is wrong with the name, if it cannot be one. */
    readonly problem?: string | undefined;
  },
) => {
  const id = h.id("problem");
  return h.form
    .class("stack")
    .attrs({ method: "get", action: CustomerRoute.DomainSearch.href(), role: "search" })
    .children(
      h.div.class("filter").children(
        h.label.class("field").children(
          h.span(domain.wanted),
          h.input.attrs({
            type: "text",
            name: "name",
            value: name,
            autocomplete: "off",
            autocapitalize: "none",
            spellcheck: "false",
            "aria-invalid": problem === undefined ? undefined : "true",
            "aria-describedby": problem === undefined ? undefined : id,
          }),
        ),
        // The category that is shown stays when someone looks for another name.
        category !== undefined && h.input.attrs({ type: "hidden", name: "category", value: category }),
        h.button.class("button button-primary").attr("type", "submit").children(common.search),
      ),
      problem !== undefined && h.p.id(id).class("field-problem").children(problem),
    );
};
