/** The files that came with a message, below it. Pictures are shown. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

/** Whether a file is a picture that every browser shows. */
const isPicture = (name: string): boolean => /\.(?:png|jpe?g|gif|webp)$/i.test(name);

export const Attached = <M, Id extends string>(
  h: Html.H<M>,
  { format }: Pick<Wording, "format">,
  files: ReadonlyArray<{ readonly id: Id; readonly name: string; readonly size: number }>,
  /** Where a file can be had. */
  href: (file: Id) => string,
) =>
  Array.isReadonlyArrayNonEmpty(files) &&
  h.ul.class("files").children(
    ...Array.map(files, ({ id, name, size }) =>
      h.li.key(id).children(
        h.a
          // It is kept and not opened, so that whoever is writing does not seem to leave the page.
          .attrs({ href: href(id), rel: "external", download: name })
          .children(isPicture(name) && h.img.attrs({ src: href(id), alt: "", height: "120", loading: "lazy" }), name),
        h.span.class("faint small").children(format.fileSize(size)),
      ),
    ),
  );
