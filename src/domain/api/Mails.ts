/** The mails that customers got, and the end of those that they do not want. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { EmailLogId } from "../Ids.ts";
import { MailEntry, MailView } from "../Mail.ts";
import { Page } from "../Page.ts";
import { CustomerAccess, NeedsOfCustomer, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const query = { before: Schema.optionalKey(EmailLogId) };

/** The mails that the people of an account got. They tell of everything in it, so only the owner reads them. */
export class OwnMailsApi extends HttpApiGroup.make("ownMails")
  .add(
    HttpApiEndpoint.get("list", "/mails", { query, success: Page(MailEntry), error }),
    HttpApiEndpoint.get("get", "/mails/:id", { params: { id: EmailLogId }, success: MailView, error }),
  )
  .annotate(NeedsOfCustomer, "mails")
  .middleware(CustomerAccess) {}

const token = { token: Schema.Redacted(Schema.String.check(Schema.isMaxLength(200))) };

/**
 * Ends news and offers with the link from one of them. Programs that read
 * mail call it when their user says so (RFC 8058). Those that only know how
 * to open a link are led to the page where the reader does it.
 */
export class NewsApi extends HttpApiGroup.make("news")
  .add(
    HttpApiEndpoint.get("showUnsubscribe", "/unsubscribe/:token", { params: token, success: HttpApiSchema.Empty(302) }),
    HttpApiEndpoint.post("unsubscribe", "/unsubscribe/:token", { params: token, error }),
  )
  .middleware(VisitorAccess) {}
