/**
 * Where the pictures of the operator are shown. A text names a picture by its
 * mark and nothing else does, so whoever asks looks for the marks in every
 * text that staff write and that is drawn with pictures. Nobody has to say
 * when a text changes. What was sent as a mail, and earlier versions of what
 * is there, do not count.
 */
import { countDistinct, eq, inArray, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Struct } from "effect";

import type { PictureId } from "#domain/Ids";
import type { PictureUse, PictureView } from "#domain/Pictures";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { isLatest } from "./Notes.ts";

interface Source {
  readonly of: PictureUse;
  readonly table: PgTable;
  /** The record that has the text. One that has several counts once. */
  readonly record: SQLWrapper;
  readonly text: SQLWrapper;
  /** Which of its texts staff have written. */
  readonly where?: SQL;
}

const {
  announcements,
  articleDrafts,
  articles,
  campaigns,
  cannedReplies,
  siteClosings,
  customerNotes,
  followUps,
  issueSummaries,
  issueUpdates,
  mailTemplates,
  productDrafts,
  products,
  projectMessages,
  quoteMessages,
  quotes,
  settingDrafts,
  settings,
  staffNoteVersions,
  ticketDrafts,
  ticketFees,
  ticketPlans,
  ticketReplies,
  ticketRules,
  ticketSendings,
} = tables;

/** What was done of a plan stands in the ticket. */
const planned = eq(ticketPlans.state, "planned");

/** Every text with pictures, by what it belongs to. A test sees to it that no translated text is missing. */
export const sources: ReadonlyArray<Source> = [
  { of: "article", table: articles, record: articles.id, text: articles.body },
  { of: "article", table: articleDrafts, record: articleDrafts.articleId, text: articleDrafts.text },
  { of: "announcement", table: announcements, record: announcements.id, text: announcements.body },
  { of: "network_issue", table: issueUpdates, record: issueUpdates.issueId, text: issueUpdates.body },
  { of: "network_issue", table: issueSummaries, record: issueSummaries.issueId, text: issueSummaries.body },
  { of: "product", table: products, record: products.id, text: products.description },
  { of: "product", table: productDrafts, record: productDrafts.productId, text: productDrafts.value },
  { of: "mail", table: mailTemplates, record: mailTemplates.id, text: mailTemplates.drafts },
  { of: "mail", table: campaigns, record: campaigns.id, text: campaigns.draft },
  { of: "mail", table: followUps, record: followUps.id, text: followUps.draft },
  { of: "ready_text", table: cannedReplies, record: cannedReplies.id, text: cannedReplies.message },
  { of: "quote", table: quotes, record: quotes.id, text: quotes.introduction },
  {
    of: "quote",
    table: quoteMessages,
    record: quoteMessages.quoteId,
    text: quoteMessages.message,
    where: eq(quoteMessages.isStaff, true),
  },
  {
    of: "ticket",
    table: ticketReplies,
    record: ticketReplies.ticketId,
    text: ticketReplies.message,
    where: eq(ticketReplies.author, "staff"),
  },
  { of: "ticket", table: ticketDrafts, record: ticketDrafts.ticketId, text: ticketDrafts.message },
  { of: "ticket", table: ticketDrafts, record: ticketDrafts.ticketId, text: ticketDrafts.note },
  { of: "ticket", table: ticketSendings, record: ticketSendings.ticketId, text: ticketSendings.answer },
  { of: "ticket", table: ticketFees, record: ticketFees.ticketId, text: ticketFees.details },
  { of: "ticket", table: ticketPlans, record: ticketPlans.ticketId, text: ticketPlans.answer, where: planned },
  { of: "ticket", table: ticketPlans, record: ticketPlans.ticketId, text: ticketPlans.note, where: planned },
  { of: "ticket_rule", table: ticketRules, record: ticketRules.id, text: ticketRules.answer },
  { of: "ticket_rule", table: ticketRules, record: ticketRules.id, text: ticketRules.note },
  {
    of: "project",
    table: projectMessages,
    record: projectMessages.projectId,
    text: projectMessages.message,
    where: eq(projectMessages.isStaff, true),
  },
  { of: "customer", table: customerNotes, record: customerNotes.customerId, text: customerNotes.text },
  {
    of: "note",
    table: staffNoteVersions,
    record: staffNoteVersions.noteId,
    text: staffNoteVersions.text,
    where: isLatest,
  },
  { of: "settings", table: settings, record: settings.key, text: settings.value },
  { of: "settings", table: settingDrafts, record: settingDrafts.rule, text: settingDrafts.value },
  // Nobody reads the text of a closing that is over.
  {
    of: "settings",
    table: siteClosings,
    record: siteClosings.id,
    text: siteClosings.text,
    where: sql`coalesce(${siteClosings.endsAt}, 'infinity') > now()`,
  },
];

/** The marks of pictures in a text, of which the part in brackets is the ID. */
const marks = "\\]\\(pictures/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\\)";

const showing = Array.map(
  sources,
  ({ of, record, table, text, where = sql`true` }) => sql`
    select ${of}::text as kind, ${record}::text as record, (regexp_matches(${text}::text, ${marks}, 'g'))[1]::uuid as picture_id
    from ${table} where ${text}::text like '%](pictures/%' and ${where}`,
);

/** Every picture that a text shows, with what has the text. */
export const uses = {
  all: sql`(${sql.join(showing, sql` union all `)}) as uses`,
  of: sql<PictureUse>`uses.kind`,
  record: sql<string>`uses.record`,
  pictureId: sql<PictureId>`uses.picture_id`,
};

/** What has some pictures in its texts, by how many of each kind. */
export const usesOf = Effect.fn("PictureUses.usesOf")(function* (pictures: ReadonlyArray<PictureId>) {
  const { read } = yield* Database;
  const { all, of, pictureId, record } = uses;
  const found = yield* read
    .select({ pictureId, of, count: countDistinct(record) })
    .from(all)
    .where(inArray(pictureId, pictures))
    .groupBy(pictureId, of)
    .orderBy(of);
  return (id: PictureId): PictureView["uses"] =>
    Array.map(
      Array.filter(found, (use) => use.pictureId === id),
      Struct.pick(["of", "count"]),
    );
});
