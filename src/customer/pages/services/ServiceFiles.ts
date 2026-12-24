/** The files that come with a service. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { foreign } from "#components/Prose";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { FileLink, sizeOf } from "../content/Sections.ts";

class ListServiceFiles extends UiHttpApi.QueryService<ListServiceFiles>()("customer/ListServiceFiles", {
  ...queries,
  group: "services",
  endpoint: "downloads",
}) {}

export const ServiceFiles = Html.component({
  name: "ServiceFiles",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    files: {
      query: ListServiceFiles,
      args: ({ props, reads: { words } }) => ({ params: props, query: { language: words.language } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const files = Option.getOrElse(AsyncResult.value(h.queries.files), Array.empty);
      return h.div.children(
        Array.isReadonlyArrayNonEmpty(files) &&
          h.section
            .class("stack")
            .children(
              h.h2(h.reads.texts.content.help.kind.files),
              h.ul
                .class("lines")
                .children(
                  ...Array.map(files, (file) =>
                    h.li
                      .key(file.id)
                      .children(
                        h.div
                          .class("lines-text")
                          .children(
                            FileLink(h, h.reads, file),
                            file.body.text !== "" &&
                              h.p
                                .class("written faint small")
                                .attr("lang", foreign(h.reads.words, file.body))
                                .children(file.body.text),
                          ),
                        h.span.class("lines-end faint small").children(sizeOf(h.reads, file)),
                      ),
                  ),
                ),
            ),
      );
    },
  })
  .pipe(Component.provide(ListServiceFiles.layer));
