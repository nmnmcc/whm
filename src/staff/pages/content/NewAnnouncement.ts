/** Where a piece of news begins, with what it tells of if somebody comes from there. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { AnnouncementInput } from "#domain/Content";
import { AnnouncementId } from "#domain/Ids";
import { NewsPlace } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AnnouncementSheet, ListSubjects } from "./AnnouncementFields.ts";
import { ListPictures } from "./PictureForm.ts";

class AddAnnouncement extends UiHttpApi.CommandService<AddAnnouncement>()("staff/AddAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "addAnnouncement",
}) {}

const AddForm = Form.make("AddForm", {
  input: AnnouncementInput,
  command: AddAnnouncement,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: AnnouncementId } });

const { Announcement: address } = Router.navigable(StaffRoute);

export const NewAnnouncement = Html.component({
  name: "NewAnnouncement",
  props: Schema.Struct({ route: StaffRoute.subset(["NewAnnouncement"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    subjects: { query: ListSubjects, args: () => ({}) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { search } = h.props.route;
      return LoadedPage(h, words, h.queries.subjects, (subjects) => {
        const begun = Array.findFirst(subjects, ({ of }) =>
          Array.contains([search.product, search.priceChange, search.networkIssue], of.id),
        );
        return Page(h, {
          props: { title: texts.titles.NewAnnouncement },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: page.title(h.h1) }),
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    title: Option.getOrElse(
                      Option.flatMapNullishOr(begun, ({ name }) => name),
                      () => ({}),
                    ),
                    body: {},
                    publishedAt: null,
                    readers: "everyone",
                    places: NewsPlace.literals,
                    subject: Option.getOrNull(Option.map(begun, ({ isOut, of }) => ({ of, isAwaited: !isOut }))),
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return AnnouncementSheet(h, h.reads, fields, form, {
                    language: search.language ?? words.house,
                    open: (language) => ({
                      href: StaffRoute.NewAnnouncement.href({ search: { ...search, language } }),
                    }),
                    subjects,
                    pictures: h.queries.pictures,
                    end: fields.finish(words.messages.common.save, StaffRoute.Announcements.href()),
                  });
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ListSubjects.layer, ListPictures.layer, AddAnnouncement.layer]));
