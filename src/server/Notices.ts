/** What an administrator is told, wherever they are: that somebody has named them. */
import { and, eq, sql } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { MentionId } from "#domain/Ids";
import { beginningOf } from "#domain/Markdown";
import type { MentionView } from "#domain/Mentions";
import { grants } from "#domain/Permission";

import { Database, Writer } from "./database/Database.ts";
import { mentions } from "./database/schema/index.ts";
import { asked, first, Office } from "./Operation.ts";
import * as Projects from "./Projects.ts";
import { ofName } from "./Reference.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";

/** Whoever does not deal with so many has no use for more of them. */
const mostMentions = 20;

/** As much of what was written as fits into a few lines. */
const glimpse = (text: string) => beginningOf(text, 200);

const byWhom = { admin: { columns: { name: true } } } as const;

/** Where the one who asks was named and has not dealt with it, the latest first, as far as they may still see what it is about. */
export const all = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const who = yield* self;
  const colleague = yield* Support.colleague;
  const found = yield* read.query.mentions.findMany({
    where: {
      adminId: who.id,
      done: false,
      OR: [
        // Each says which kind it is about, as nothing is said of the tickets and projects of somebody who sees all of them.
        ...(grants(who.permissions, "support")
          ? [{ replyId: { isNotNull: true }, reply: { ticket: Support.seenBy(colleague) } } as const]
          : []),
        ...(settings.projects && grants(who.permissions, "projects")
          ? [{ messageId: { isNotNull: true }, message: { project: Projects.seenBy(who) } } as const]
          : []),
        ...(grants(who.permissions, "customers") ? [{ noteId: { isNotNull: true } } as const] : []),
        // Without any of these they see none, and without any condition they would see all.
        { RAW: () => sql`false` },
      ],
    },
    columns: { id: true },
    with: {
      reply: {
        columns: { message: true, createdAt: true },
        with: { ...byWhom, ticket: { columns: { id: true, number: true, subject: true } } },
      },
      message: {
        columns: { message: true, createdAt: true },
        with: { ...byWhom, project: { columns: { id: true, title: true } } },
      },
      note: { columns: { text: true, createdAt: true }, with: { ...byWhom, customer: ofName } },
    },
    orderBy: { id: "desc" },
    limit: mostMentions,
  });
  return Array.flatMap(found, ({ id, message, note, reply }): ReadonlyArray<MentionView> => {
    if (reply !== null) {
      const { admin, createdAt, message: text, ticket } = reply;
      return [
        { id, place: { _tag: "Ticket", ...ticket }, author: admin?.name ?? null, text: glimpse(text), createdAt },
      ];
    }
    if (message !== null) {
      const { admin, createdAt, message: text, project } = message;
      return [
        { id, place: { _tag: "Project", ...project }, author: admin?.name ?? null, text: glimpse(text), createdAt },
      ];
    }
    if (note === null) return [];
    const { admin, createdAt, customer, text } = note;
    return [{ id, place: { _tag: "Customer", customer }, author: admin?.name ?? null, text: glimpse(text), createdAt }];
  });
}).pipe(Effect.withSpan("Notices.all"));

/** Says whether they have dealt with it. That is nobody else's business either. */
export const handle = Effect.fn("Notices.handle")(function* (id: MentionId, done: boolean) {
  const writer = yield* Writer;
  const { id: adminId } = yield* self;
  yield* asked(
    first(
      writer
        .update(mentions)
        .set({ done })
        .where(and(eq(mentions.id, id), eq(mentions.adminId, adminId)))
        .returning({ id: mentions.id }),
    ),
  );
});
