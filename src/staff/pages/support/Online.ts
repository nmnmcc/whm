/** Who has a ticket open besides the reader, and what they write there. */
import { Array, type DateTime, pipe, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Lines } from "#components/Lines";
import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { Drafts } from "#domain/Drafts";
import { AdminId, TicketId } from "#domain/Ids";

import * as Answering from "../../Answering.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { spoken } from "./Composer.ts";

const Message = UiSchema.TaggedEnum({ TookOver: { from: AdminId } });

interface Person {
  readonly id: string;
  readonly name: string;
  readonly isWriting: boolean;
  /** What they have begun to write. */
  readonly writes: { readonly internal: boolean; readonly since: DateTime.Utc } | null;
  /** Whose draft the reader can go on with. */
  readonly from: AdminId | null;
}

export const Online = Html.component({
  name: "Online",
  props: Schema.Struct({ ticketId: TicketId, others: Drafts.fields.others }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, rights: Rights, answering: Answering.Answering },
}).make({
  init: () => null,
  update: ($, { from }) => $.send(Answering.Answering, Answering.TookOver({ ticketId: $.props.ticketId, from })),
  view: (h) => {
    const { answering, rights, texts, visit, words } = h.reads;
    const { composer, online: own } = texts.support;
    const { others, ticketId } = h.props;
    const { session } = visit;
    const saved = answering.saved?.ticketId === ticketId ? answering.saved : null;

    const there = Array.map(answering.present, ({ id, name, writes }): Person => ({
      id,
      name,
      isWriting: writes !== null,
      writes,
      from: writes === null ? null : id,
    }));
    /** What somebody has begun and left can still be gone on with. */
    const away = pipe(
      others,
      Array.filter(({ id }) => !Array.some(there, (one) => one.id === id && one.writes !== null)),
      Array.map(({ changedAt, id, internal, name }): Person => ({
        id,
        name,
        isWriting: false,
        writes: { internal, since: changedAt },
        from: id,
      })),
    );
    const colleagues = [...Array.filter(there, ({ id }) => !Array.some(away, (one) => one.id === id)), ...away];
    if (Array.isReadonlyArrayEmpty(colleagues)) return h.div;
    const people = [
      ...colleagues,
      ...(session === null || saved === null
        ? []
        : [{ id: session.id, name: session.name, isWriting: true, writes: saved, from: null } satisfies Person]),
    ];
    const drafts = Array.filter(colleagues, ({ from }) => from !== null);
    const takeOver = ({ from, name }: Person, isOnly: boolean) =>
      from !== null &&
      rights.may() &&
      Button(h, {
        label: isOnly ? own.takeOver : own.takeOverFrom(name),
        look: "text",
        onPress: Message.TookOver({ from }),
      });
    const [only] = drafts;

    return h.div.children(
      Part(
        h,
        { title: own.title, more: drafts.length === 1 && only !== undefined && takeOver(only, true) },
        Lines(
          h,
          null,
          Array.map(people, (person) => ({
            key: person.id,
            name: person.name,
            about:
              person.writes === null
                ? undefined
                : (person.writes.internal ? own.note : own.reply)(spoken(words, person.writes.since)),
            end: h.div
              .class("row")
              .children(
                person.isWriting
                  ? Status(h, "info", own.writing)
                  : person.writes !== null && Status(h, "quiet", composer.draft),
                drafts.length > 1 && takeOver(person, false),
              ),
          })),
        ),
      ),
    );
  },
});
