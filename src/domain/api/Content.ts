/** What the operator publishes, for everyone who reads it. Each text comes in the language of the reader, if there is one. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AnnouncementView, ArticleEntry, ArticleView, NetworkIssueView, Section, Wanted } from "../Content.ts";
import { NotFound, Refused } from "../Errors.ts";
import { StartView } from "../Front.ts";
import { AnnouncementId, ArticleId, NetworkIssueId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { Page } from "../Page.ts";
import { VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const query = { language: Language };
const article = { id: ArticleId };

export class ContentApi extends HttpApiGroup.make("content")
  .add(
    /** What is written on the first page. */
    HttpApiEndpoint.get("start", "/start", { query, success: StartView, error }),
    HttpApiEndpoint.get("announcements", "/announcements", {
      query: { ...query, before: Schema.optionalKey(AnnouncementId) },
      success: Page(AnnouncementView),
      error,
    }),
    HttpApiEndpoint.get("announcement", "/announcements/:id", {
      params: { id: AnnouncementId },
      query,
      success: AnnouncementView,
      error,
    }),
    HttpApiEndpoint.get("sections", "/knowledge-base", { query, success: Schema.Array(Section), error }),
    HttpApiEndpoint.get("search", "/articles", {
      query: { ...query, search: Wanted },
      success: Schema.Array(ArticleEntry),
      error,
    }),
    HttpApiEndpoint.get("article", "/articles/:id", { params: article, query, success: ArticleView, error }),
    HttpApiEndpoint.post("countView", "/articles/:id/views", { params: article, error }),
    HttpApiEndpoint.post("countUseful", "/articles/:id/thanks", { params: article, error }),
    HttpApiEndpoint.get("networkIssues", "/network-issues", {
      query: { ...query, before: Schema.optionalKey(NetworkIssueId) },
      success: Page(NetworkIssueView),
      error,
    }),
  )
  .middleware(VisitorAccess) {}
