/** Where the parts of the manual begin that are made: what they are, and all that is in them. */
import { Array, pipe } from "effect";
import type { Markdown } from "effect/ui/html";

import { heading, link, name, paragraph, table, text } from "./Blocks.ts";
import { entries } from "./Manual.ts";
import type { Page, Part } from "./Page.ts";
import { fileAt, site } from "./Project.ts";

const here = (path: string): string => new URL(path, site).href;

/** All pages of a part, with those together that have something in common. */
const listed = (
  pages: ReadonlyArray<Page>,
  part: Part,
  head: readonly [string, string],
): ReadonlyArray<Markdown.Block> =>
  pipe(
    Array.filter(pages, (page) => page.part === part),
    Array.match({
      onEmpty: () => [],
      onNonEmpty: Array.groupWith((one, other) => one.group === other.group),
    }),
    Array.flatMap((members) => [
      heading(2, text(Array.headNonEmpty(members).group ?? "")),
      table(
        head,
        Array.map(members, ({ description, path, title }) => [link(here(path), text(title)), text(description)]),
      ),
    ]),
  );

export const indices = (pages: ReadonlyArray<Page>): ReadonlyArray<Page> => [
  {
    part: "api",
    group: null,
    file: "docs/api/reference",
    path: entries.api,
    title: "Reference of the API",
    description: "Every call of the API, with what it takes and what it answers.",
    document: {
      blocks: [
        paragraph(
          text(
            "This is made from the contract that the program itself is checked against. The pages of wsctl call the same API. ",
          ),
          text("Programs use the part for staff, with a key: "),
          link(here("docs/api/"), text("how to call it")),
          text(" says more. The whole is also there as "),
          link(here("docs/api/openapi.json"), text("OpenAPI 3.1")),
          text("."),
        ),
        paragraph(
          text(
            "What is sent and answered is JSON, written here as a type of TypeScript. A comment says what else a value has to be.",
          ),
        ),
        paragraph(
          text(
            "The rules that can forbid a call are found in the source as well, so there may be one among them that never does. Besides, whatever names a record that is not there is refused with the rule ",
          ),
          name("reference_missing"),
          text("."),
        ),
        ...listed(pages, "api", ["Part", "What is in it"]),
      ],
    },
  },
  {
    part: "modules",
    group: null,
    file: "docs/modules",
    path: entries.modules,
    title: "The source, module by module",
    description: "What each module of wsctl is for and what it exports, as its own comments say it.",
    document: {
      blocks: [
        paragraph(
          text("This is for whoever works on wsctl. It is made from the comments in the source by "),
          link("https://www.npmjs.com/package/@effect/docgen", name("@effect/docgen")),
          text(", which also runs the examples in them. Begin with "),
          link(here("docs/architecture/"), text("the architecture")),
          text(" and with "),
          link(fileAt("AGENTS.md"), text("the rules of the code")),
          text("."),
        ),
        ...listed(pages, "modules", ["Module", "What it is"]),
      ],
    },
  },
];
