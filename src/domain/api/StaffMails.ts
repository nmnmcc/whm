/** The templates of the mails, what staff write to customers, and the log of everything that was sent. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { CustomerId, EmailLogId, IncomingMailId, TemplateId } from "../Ids.ts";
import { IncomingEntry, IncomingFilter, IncomingView } from "../Incoming.ts";
import { Language } from "../Language.ts";
import { StaffMailEntry, StaffMailFilter, StaffMailView } from "../Mail.ts";
import { Belongings, Mailed, Mailing, Meant, Reach } from "../Mailings.ts";
import { Draft, Matter, Topic } from "../Message.ts";
import { Page } from "../Page.ts";
import {
  Attempt,
  Beginning,
  DeliveryInput,
  OwnTemplateEdit,
  OwnTemplateInput,
  OwnTemplateView,
  Rendition,
  TemplateEntry,
  TemplateKey,
  TemplateName,
  TemplateState,
  TemplateView,
} from "../Templates.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const template = { message: TemplateName };
const own = { id: TemplateId };
const query = { before: Schema.optionalKey(EmailLogId) };

export class MailTemplatesApi extends HttpApiGroup.make("mailTemplates")
  .add(
    HttpApiEndpoint.get("list", "/mail-templates", { success: Schema.Array(TemplateEntry), error }),
    HttpApiEndpoint.get("get", "/mail-templates/:message", { params: template, success: TemplateView, error }),
    /** The messages with a link that lets their reader in, and those that warn of others who get in, need `all`. */
    HttpApiEndpoint.put("mark", "/mail-templates/:message", {
      params: template,
      payload: TemplateState,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("save", "/mail-templates/:message/drafts/:language", {
      params: { ...template, language: Language },
      payload: Draft,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.delete("reset", "/mail-templates/:message/drafts/:language", {
      params: { ...template, language: Language },
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("deliver", "/mail-templates/:template/delivery", {
      params: { template: TemplateKey },
      payload: withFiles(DeliveryInput),
      error: [...error, Forbidden],
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(UploadLimit),
    /** The templates of the operator's own, with which any colleague can begin a mail. */
    HttpApiEndpoint.get("own", "/own-mail-templates", {
      success: Schema.Array(OwnTemplateView),
      error,
    }).annotate(NeedsOfStaff, "any"),
    HttpApiEndpoint.get("getOwn", "/own-mail-templates/:id", { params: own, success: OwnTemplateView, error }),
    HttpApiEndpoint.post("add", "/own-mail-templates", {
      payload: OwnTemplateInput,
      success: TemplateId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("edit", "/own-mail-templates/:id", { params: own, payload: OwnTemplateEdit, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.delete("remove", "/own-mail-templates/:id", { params: own, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** Shows what words would look like, with made-up facts. */
    HttpApiEndpoint.post("preview", "/mail-attempts/preview", {
      payload: Attempt,
      success: Rendition,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** Sends the same to whoever asks for it. */
    HttpApiEndpoint.post("sendTest", "/mail-attempts/test", { payload: Attempt, error }).annotate(NeedsOfStaff, "any"),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

export class MailingsApi extends HttpApiGroup.make("mailings")
  .add(
    HttpApiEndpoint.post("send", "/mailings", { payload: Mailing, success: Mailed, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Sends nothing. It says who would get it. */
    HttpApiEndpoint.post("count", "/mailings/count", { payload: Meant, success: Reach, error }).annotate(
      NeedsOfStaff,
      "customers",
    ),
    /** The people and the files of the account that a mail is about. */
    HttpApiEndpoint.post("belongings", "/mailings/belongings", {
      payload: Matter,
      success: Belongings,
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /** The messages of wsctl with whose words a mail about a topic can begin. */
    HttpApiEndpoint.get("beginnings", "/mailings/beginnings", {
      query: { topic: Topic },
      success: Schema.Array(Beginning),
      error,
    }),
    /** Sends a mail of the log once more to whom it went, as it was or changed. */
    HttpApiEndpoint.post("again", "/customers/:customerId/mails/:id/again", {
      params: { customerId: CustomerId, id: EmailLogId },
      payload: Draft,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

const customer = { customerId: CustomerId };

export class MailLogApi extends HttpApiGroup.make("mailLog")
  .add(
    HttpApiEndpoint.get("list", "/mails", { query: StaffMailFilter, success: Page(StaffMailEntry), error }),
    HttpApiEndpoint.get("get", "/mails/:id", { params: { id: EmailLogId }, success: StaffMailView, error }),
    HttpApiEndpoint.get("ofCustomer", "/customers/:customerId/mails", {
      params: customer,
      query,
      success: Page(StaffMailEntry),
      error,
    }).annotate(NeedsOfStaff, "customers"),
    HttpApiEndpoint.get("getOfCustomer", "/customers/:customerId/mails/:id", {
      params: { ...customer, id: EmailLogId },
      success: StaffMailView,
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /** The mails that people have sent to the departments. */
    HttpApiEndpoint.get("incoming", "/incoming-mails", {
      query: IncomingFilter,
      success: Page(IncomingEntry),
      error,
    }),
    HttpApiEndpoint.get("getIncoming", "/incoming-mails/:id", {
      params: { id: IncomingMailId },
      success: IncomingView,
      error,
    }),
  )
  .annotate(AreaOfStaff, "logs")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
