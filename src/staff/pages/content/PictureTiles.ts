/** Pictures beside each other, each with what it is, where it is used, and what can be done with it. */
import { Array, DateTime, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { BareCheck } from "#components/Control";
import { PictureRoute } from "#components/Pictures";
import { Chose, Chosen } from "#components/Several";
import { Words } from "#components/Words";
import { PictureId } from "#domain/Ids";
import { type PictureType, PictureView } from "#domain/Pictures";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class RemovePicture extends UiHttpApi.CommandService<RemovePicture>()("staff/RemovePicture", {
  ...commands,
  group: "staffContent",
  endpoint: "removePicture",
}) {}

const RemoveButton = Action.make("RemoveButton", PictureId, {
  command: RemovePicture,
  needs: "content.delete",
  args: (id) => ({ params: { id } }),
});

/** What each kind of picture is called, in every language. */
export const formats: Readonly<Record<PictureType, string>> = {
  "image/gif": "GIF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
};

/** Where a picture is. The moment is there for the browser, which would show another one that it knows by the same address. */
const sourceOf = ({ id, since }: PictureView): string =>
  `${PictureRoute.Picture.href({ params: { id } })}?since=${DateTime.toEpochMillis(since)}`;

const Message = Schema.TaggedStruct("Ticked", { id: PictureId, isTicked: Schema.Boolean });

export const PictureTiles = Html.component({
  name: "PictureTiles",
  props: Schema.Struct({
    pictures: Schema.Array(Schema.toType(PictureView)),
    route: StaffRoute.subset(["Pictures"]),
  }),
  model: Schema.Null,
  message: Message,
  reads: { chosen: Chosen, texts: Texts, visit: Visit, words: Words },
})
  .make({
    init: () => null,
    update: ($, { id, isTicked }) => {
      const chosen = $.reads.chosen ?? [];
      return $.send(Chosen, Chose({ ids: isTicked ? [...chosen, id] : Array.filter(chosen, (one) => one !== id) }));
    },
    view: (h) => {
      const { chosen, texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const own = texts.content.pictures;
      const { pictures, route } = h.props;
      const { edit: _edit, part: _part, ...search } = route.search;
      const mayChange = visit.may("content.change");
      return h.ul.class("card gallery").children(
        ...Array.map(pictures, (picture) => {
          const { height, id, name, size, type, uses, width } = picture;
          const isUsed = Array.isReadonlyArrayNonEmpty(uses);
          return h.li.key(id).children(
            h.a
              .class("gallery-shown")
              .attrs({ href: sourceOf(picture), rel: "external", "aria-label": name })
              .children(h.img.attrs({ src: sourceOf(picture), alt: "", loading: "lazy" })),
            h.div.class("row").children(
              chosen !== null &&
                BareCheck(h, {
                  label: common.several.choose(name),
                  isChecked: Array.contains(chosen, id),
                  onToggle: (isTicked) => ({ _tag: "Ticked", id, isTicked }),
                }),
              h.strong.class("breaking").children(name),
            ),
            h.div
              .class("faint small")
              .children(own.facts(formats[type], format.number(width), format.number(height), format.fileSize(size))),
            h.div
              .class("faint small")
              .children(
                isUsed
                  ? [own.use, " ", format.list(Array.map(uses, ({ count, of }) => own.uses[of](format.count(count))))]
                  : own.unused,
              ),
            h.div.class("row").children(
              mayChange &&
                LinkButton(h, {
                  label: common.edit,
                  look: "text",
                  href: StaffRoute.Pictures.href({ search: { ...search, edit: id } }),
                }),
              mayChange &&
                LinkButton(h, {
                  label: own.replace,
                  look: "text",
                  href: StaffRoute.Pictures.href({ search: { ...search, edit: id, part: "file" } }),
                }),
              RemoveButton(h, {
                key: id,
                props: {
                  subject: id,
                  label: common.remove,
                  look: "text",
                  doubt: {
                    question: texts.catalog.question(name),
                    consequence: isUsed ? own.consequence : texts.catalog.consequence,
                  },
                },
              }),
            ),
          );
        }),
      );
    },
  })
  .pipe(Component.provide(RemovePicture.layer));
