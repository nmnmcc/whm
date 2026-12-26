/** How wsctl is set up: servers, processors, registrars, currencies, taxes and the rules of the operator. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  BlockInput,
  BlockTrial,
  BlockView,
  SignedInFrom,
  TriedAddress,
  TrustedNetworkInput,
  TrustedNetworkView,
} from "../Blocks.ts";
import { CaptchaFigures, CaptchaInput, CaptchaView } from "../Captcha.ts";
import { MailConnection } from "../Connections.ts";
import { CurrencyEdit, CurrencyInput, CurrencyView, ExchangeView, OwnAmountCounts } from "../Currencies.ts";
import { FormatState } from "../Electronic.ts";
import { NotFound, Refused } from "../Errors.ts";
import { BlockId, MailAccountId, ServerId, TaxRuleId, TrustedNetworkId } from "../Ids.ts";
import { MailAccountEdit, MailAccountInput, MailAccountView, MailKeeper, MailSending } from "../MailAccounts.ts";
import { GatewayName, GatewayView, ModuleView, PanelView, ModuleName } from "../Modules.ts";
import { Network } from "../Network.ts";
import { Optional as NumberingOptional, SeriesInput, SeriesView } from "../Numbering.ts";
import { Page } from "../Page.ts";
import { WaySettings, WayView } from "../Payments.ts";
import { PluginsView, Remains } from "../Plugins.ts";
import { Retention } from "../Retention.ts";
import { SecondStepShares } from "../SecondSteps.ts";
import {
  Fingerprint,
  ServerAccess,
  ServerConnection,
  ServerEdit,
  ServerGroup,
  ServerInput,
  ServerServices,
  ServerTrial,
  ServerView,
  StorageUse,
} from "../Servers.ts";
import { SettingsChange, SettingsForm } from "../Settings.ts";
import {
  GuardedPublication,
  Publication,
  RuleName,
  RulesChange,
  SettingsDraft,
  SettingsVersion,
  SettingsVersionFilter,
  SettingsVersionView,
  VersionInAddress,
  VersionNumber,
} from "../SettingsVersions.ts";
import { SetupState } from "../SetupState.ts";
import { SiteClosingInput, SiteClosings } from "../SiteClosings.ts";
import { ServerState } from "../Systems.ts";
import { TaxRuleInput, TaxRuleView, UnionProposal, UnionRules } from "../TaxRules.ts";
import { CurrencyCode, Email } from "../Text.ts";
import { DocumentKind } from "../Vocabulary.ts";
import { WebsiteView } from "../Websites.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity, StaffInPerson } from "./Access.ts";
import { orderOf } from "./Catalog.ts";

const error = [Refused, NotFound];
const server = { id: ServerId };
const mailAccount = { id: MailAccountId };
const currency = { code: CurrencyCode };
const taxRule = { id: TaxRuleId };
const block = { id: BlockId };

export class SetupApi extends HttpApiGroup.make("setup")
  .add(
    /** What is set up besides the rules of the operator: what is connected, and how many there are of everything else. */
    HttpApiEndpoint.get("state", "/setup", { success: SetupState, error }),
    /** The rules of the operator. */
    HttpApiEndpoint.get("settings", "/settings", { success: SettingsForm, error }),
    /**
     * Has the rules that are sent hold from now on. The others stay as they are. If any is another than before, there is
     * a new version of all rules. The answer is the number of the version that holds now.
     */
    HttpApiEndpoint.put("saveSettings", "/settings", { payload: Publication, success: VersionNumber, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /**
     * The same for all rules, also those that decide who gets in, which scripts of others run on the pages and what is
     * deleted for good. Whoever could change them could get in as anybody.
     */
    HttpApiEndpoint.put("saveSafeguards", "/settings/safeguards", {
      payload: GuardedPublication,
      success: VersionNumber,
      error,
    })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** The rules that administrators have changed on the pages and not published. They do not hold yet. */
    HttpApiEndpoint.get("settingsDraft", "/settings/draft", { success: SettingsDraft, error }),
    /** Puts the rules that are sent into the draft, or takes them out of it if they are what holds already. */
    HttpApiEndpoint.put("draftSettings", "/settings/draft", { payload: SettingsChange, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** The same for all rules, as when they are saved. */
    HttpApiEndpoint.put("draftSafeguards", "/settings/draft/safeguards", { payload: RulesChange, error }).annotate(
      NeedsOfStaff,
      "all",
    ),
    /** Takes a rule out of the draft. */
    HttpApiEndpoint.delete("undoDraft", "/settings/draft/:rule", { params: { rule: RuleName }, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Takes everything out of the draft. */
    HttpApiEndpoint.delete("discardDraft", "/settings/draft", { error }).annotate(NeedsOfStaff, "settings.change"),
    /** The versions of the rules, the newest first. That is the one that holds. */
    HttpApiEndpoint.get("settingsVersions", "/settings/versions", {
      query: SettingsVersionFilter,
      success: Page(SettingsVersion),
      error,
    }),
    /** All rules as they were in a version. Whoever saves some of them again has a new version with those. */
    HttpApiEndpoint.get("settingsVersion", "/settings/versions/:number", {
      params: { number: VersionInAddress },
      success: SettingsVersionView,
      error,
    }),

    /** Whether customers find the pages closed, when they will, and when they did. */
    HttpApiEndpoint.get("siteClosings", "/site-closing", { success: SiteClosings, error }),
    /**
     * Closes the pages for customers, at once or by plan, or changes the closing that has not ended. It holds as soon as it
     * is saved. Staff, the API, mails, payments and jobs go on.
     */
    HttpApiEndpoint.put("saveSiteClosing", "/site-closing", { payload: SiteClosingInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Opens the pages again, or takes back a closing that has not begun. */
    HttpApiEndpoint.delete("openSite", "/site-closing", { error }).annotate(NeedsOfStaff, "settings.change"),

    /**
     * What customers can receive of their documents, with what is still missing for each format. The rules count as they
     * wait in the draft.
     */
    HttpApiEndpoint.get("einvoiceFormats", "/setup/e-invoices", { success: Schema.Array(FormatState), error }),

    /**
     * How many records there are of each kind that is deleted at some age, how many of them the next daily work deletes, and
     * how many it would delete by the draft.
     */
    HttpApiEndpoint.get("retention", "/setup/retention", { success: Retention, error }),

    /** How many administrators and how many customers have set up a second step for signing in. */
    HttpApiEndpoint.get("secondSteps", "/setup/second-steps", { success: SecondStepShares, error }),

    /** The own websites whose pages may ask the store, and whether they do. */
    HttpApiEndpoint.get("websites", "/websites", { success: Schema.Array(WebsiteView), error }),

    /** How each kind of document is numbered, and how it goes on. */
    HttpApiEndpoint.get("numbers", "/numbers", { success: Schema.Array(SeriesView), error }),
    /**
     * Says how a kind of document is numbered from now on. What counted with the invoices has numbers of its own then.
     * They go on from the same number as before or from a higher one, so that none is given twice.
     */
    HttpApiEndpoint.put("editNumbers", "/numbers/:document", {
      params: { document: DocumentKind },
      payload: SeriesInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Lets corrections count on with the invoices, or makes no proformas any more. */
    HttpApiEndpoint.delete("stopNumbers", "/numbers/:document", {
      params: { document: NumberingOptional },
      error,
    }).annotate(NeedsOfStaff, "settings.change"),

    /** The servers on which services are set up. */
    HttpApiEndpoint.get("servers", "/servers", { success: Schema.Array(ServerView), error }),
    /** Adds a server. Its secret is sealed, and no answer has it. */
    HttpApiEndpoint.post("addServer", "/servers", { payload: ServerInput, success: ServerId, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /**
     * Finds out, before a server is added, how far wsctl comes with it: whether its name leads somewhere, who answers there
     * with which certificate, and whether the panel lets wsctl in. Nothing is kept. A certificate that is neither valid nor
     * trusted ends it, so that nobody else learns the secret.
     */
    HttpApiEndpoint.post("tryServer", "/server-trials", { payload: ServerAccess, success: ServerTrial, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** A server, without its secret. */
    HttpApiEndpoint.get("server", "/servers/:id", { params: server, success: ServerView, error }),
    /** How a server did in the last 24 hours, what waits for somebody there, and what was wrong or is planned. */
    HttpApiEndpoint.get("serverState", "/servers/:id/state", { params: server, success: ServerState, error }),
    /** The services on a server by what they are of, and what they bring in within a month. */
    HttpApiEndpoint.get("serverServices", "/servers/:id/services", {
      params: server,
      success: ServerServices,
      error,
    }).annotate(NeedsOfStaff, "reports.servers"),
    /** The services that take the most of what they may store on a server, the fullest first. */
    HttpApiEndpoint.get("serverStorage", "/servers/:id/storage", {
      params: server,
      success: Schema.Array(StorageUse),
      error,
    }).annotate(NeedsOfStaff, "reports.usage"),
    /**
     * Changes a server. A secret that is left out stays, but has to be given again if the host name or the port
     * changes.
     */
    HttpApiEndpoint.put("editServer", "/servers/:id", { params: server, payload: ServerEdit, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Deletes a server on which no service was ever set up. */
    HttpApiEndpoint.delete("removeServer", "/servers/:id", { params: server, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** A link that signs whoever asks in to the panel of the server, as the user of wsctl there. */
    HttpApiEndpoint.post("enterServer", "/servers/:id/sign-ins", {
      params: server,
      success: Schema.URLFromString,
      error,
    })
      .annotate(NeedsOfStaff, "settings.panels")
      .middleware(StaffInPerson)
      .middleware(Confirmed),
    /** The groups that servers name, and how each of them fills. */
    HttpApiEndpoint.get("serverGroups", "/server-groups", { success: Schema.Array(ServerGroup), error }),
    /** Says how new services are shared among the servers of a group: to the emptiest, or to each in turn. */
    HttpApiEndpoint.put("saveServerGroup", "/server-groups", { payload: ServerGroup, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Takes this certificate as that of a server whose certificate is not checked, and no other from then on. */
    HttpApiEndpoint.put("trustCertificate", "/servers/:id/certificate", {
      params: server,
      payload: Schema.Struct({ certificate: Fingerprint }),
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Finds out whether the panel can be reached and lets wsctl in. */
    HttpApiEndpoint.get("serverConnection", "/servers/:id/connection", {
      params: server,
      success: ServerConnection,
      error,
    }),

    /**
     * The accounts at mail servers. One is only saved if it works, unless somebody has to consent first. The links with
     * which people choose a new password go through them, so only those decide about them who may do everything.
     */
    HttpApiEndpoint.get("mailAccounts", "/mail-accounts", { success: Schema.Array(MailAccountView), error }),
    /**
     * Adds a mail account from which wsctl sends or in which it reads. Its password is sealed, and no answer has it.
     */
    HttpApiEndpoint.post("addMailAccount", "/mail-accounts", {
      payload: MailAccountInput,
      success: MailAccountId,
      error,
    })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Who keeps the mailbox of an address, as its domain says in the DNS, and through which servers one reads and sends there. */
    HttpApiEndpoint.get("mailKeeper", "/mail-keeper", {
      query: Schema.Struct({ address: Email }),
      success: MailKeeper,
      error,
    }),
    /** A mail account without its password: how it does, and what came and went through it today. */
    HttpApiEndpoint.get("mailAccount", "/mail-accounts/:id", { params: mailAccount, success: MailConnection, error }),
    /**
     * Changes a mail account. A password that is left out stays, but has to be given again if the mail server changes.
     */
    HttpApiEndpoint.put("editMailAccount", "/mail-accounts/:id", {
      params: mailAccount,
      payload: MailAccountEdit,
      error,
    })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** Deletes a mail account. */
    HttpApiEndpoint.delete("removeMailAccount", "/mail-accounts/:id", { params: mailAccount, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** Where whoever the mailbox belongs to lets wsctl in. They come back to wsctl from there. */
    HttpApiEndpoint.post("askConsent", "/mail-accounts/:id/consent", {
      params: mailAccount,
      success: Schema.URLFromString,
      error,
    })
      .annotate(NeedsOfStaff, "all")
      .middleware(StaffInPerson)
      .middleware(Confirmed),

    /** The way that the mails of wsctl take, and whether they get away. */
    HttpApiEndpoint.get("mailSending", "/mail-sending", { success: MailSending, error }),
    /**
     * Stops all mails, or lets them go out again. Meanwhile they are only written down, those with a link for a new
     * password as well, and they are not sent later.
     */
    HttpApiEndpoint.put("switchMails", "/mail-sending", {
      payload: Schema.Struct({ on: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Sends a mail to whoever asks, on the way that all mails take. It leaves even while the others are stopped. */
    HttpApiEndpoint.post("testMails", "/mail-sending/tests", { error }).annotate(NeedsOfStaff, "settings.change"),

    /**
     * The plugins that the installation names, loaded or not, and what those that are gone left. A plugin that is
     * switched off is asked for nothing, and keeps its settings and records.
     */
    HttpApiEndpoint.get("plugins", "/plugins", { success: PluginsView, error }),
    /**
     * Switches a plugin on or off. One that is off is asked for nothing new, but payments under way still arrive and can
     * be refunded.
     */
    HttpApiEndpoint.put("switchPlugin", "/plugins/:name", {
      params: { name: ModuleName },
      payload: Schema.Struct({ enabled: Schema.Boolean }),
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Forgets the settings and records that a plugin that is gone left. */
    HttpApiEndpoint.delete("forgetRemains", "/plugin-remains/:kind/:name", { params: Remains.fields, error })
      .annotate(NeedsOfStaff, "settings.delete")
      .middleware(Confirmed),

    /**
     * All payment providers that the plugins bring, whether or not they are in use. Their secrets are only named.
     */
    HttpApiEndpoint.get("gateways", "/gateways", { success: Schema.Array(GatewayView), error }),
    /** The ways to pay in the order in which customers see them: what each is called, and from whom it takes what. */
    HttpApiEndpoint.get("ways", "/ways", { success: Schema.Array(WayView), error }),
    /** Puts the ways to pay into another order. Those that are not named follow as they stood. */
    HttpApiEndpoint.put("arrangeWays", "/ways", { payload: orderOf(GatewayName), error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /**
     * Says what a way to pay is called, whether orders, invoices and renewals are paid with it, by whom, in which
     * currencies, and how much it takes.
     */
    HttpApiEndpoint.put("saveWay", "/ways/:gateway", {
      params: { gateway: GatewayName },
      payload: WaySettings,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /**
     * The panels that the plugins bring: with what each lets wsctl in to a server, and what a product tells it about
     * the accounts of its services.
     */
    HttpApiEndpoint.get("panels", "/panels", { success: Schema.Array(PanelView), error }),
    /** The registrars, and which of them are set up. */
    HttpApiEndpoint.get("registrars", "/registrars", { success: Schema.Array(ModuleView), error }),

    /** The tax authorities that check tax numbers, and which of them are set up. */
    HttpApiEndpoint.get("authorities", "/tax-authorities", { success: Schema.Array(ModuleView), error }),
    /** The access points through which invoices are sent as data, and which of them are set up. */
    HttpApiEndpoint.get("accessPoints", "/access-points", { success: Schema.Array(ModuleView), error }),

    /** The default one comes first. Everyone on the staff writes amounts in them. */
    HttpApiEndpoint.get("currencies", "/currencies", { success: Schema.Array(CurrencyView), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Adds a currency. */
    HttpApiEndpoint.post("addCurrency", "/currencies", { payload: CurrencyInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Changes a currency. */
    HttpApiEndpoint.put("editCurrency", "/currencies/:code", {
      params: currency,
      payload: CurrencyEdit,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Deletes a currency that nothing uses. */
    HttpApiEndpoint.delete("removeCurrency", "/currencies/:code", { params: currency, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /**
     * What the currencies are worth now, and by the rates that the European Central Bank had when it was asked last: with
     * the products that would cost something else by those, if prices follow the rates.
     */
    HttpApiEndpoint.get("exchange", "/currencies/exchange", { success: ExchangeView, error }),
    /** Asks the European Central Bank for its latest rates. They are only noted, and change nothing until they are taken. */
    HttpApiEndpoint.post("lookUpRates", "/currencies/rates/latest", { error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /**
     * How many records have amounts in the default currency. They are converted with the amounts in the settings when
     * another one takes its place.
     */
    HttpApiEndpoint.get("ownAmounts", "/currencies/own-amounts", { success: OwnAmountCounts, error }),
    /**
     * Makes it the default one, to which all rates refer. All amounts that the operator has set once for everybody, such
     * as fees, limits and costs, are converted. Prices, invoices and what was agreed stay as they are.
     */
    HttpApiEndpoint.post("makeStandard", "/currencies/:code/default", { params: currency, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Takes the rates that the European Central Bank had when it was asked last, and makes the prices anew if they follow them. */
    HttpApiEndpoint.post("takeRates", "/currencies/rates", { error }).annotate(NeedsOfStaff, "settings.change"),

    /** The taxes, and for which places they are. */
    HttpApiEndpoint.get("taxRules", "/tax-rules", { success: Schema.Array(TaxRuleView), error }),
    /** Adds a tax. The rate of one that follows a state is asked for before, so that the answer may take a moment. */
    HttpApiEndpoint.post("addTaxRule", "/tax-rules", { payload: TaxRuleInput, success: TaxRuleId, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Changes a tax. Invoices that were issued stay as they are. */
    HttpApiEndpoint.put("editTaxRule", "/tax-rules/:id", { params: taxRule, payload: TaxRuleInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Deletes a tax. Invoices that were issued stay as they are. */
    HttpApiEndpoint.delete("removeTaxRule", "/tax-rules/:id", { params: taxRule, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),

    /** The networks to which something is closed, and the domains of e-mail addresses with which nobody makes an account. */
    HttpApiEndpoint.get("blocks", "/blocks", { success: Schema.Array(BlockView), error }),
    /** Closes something to an address or a network, or keeps the addresses of a mail domain from making accounts. */
    HttpApiEndpoint.post("addBlock", "/blocks", { payload: BlockInput, success: BlockId, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Changes who is kept out, from what, why or until when. */
    HttpApiEndpoint.put("editBlock", "/blocks/:id", { params: block, payload: BlockInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Lets them in again. */
    HttpApiEndpoint.delete("removeBlock", "/blocks/:id", { params: block, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),

    /** What is closed to an address or a network, or to a mail address, and by which block. */
    HttpApiEndpoint.get("tryAddress", "/blocks/trial", {
      query: Schema.Struct({ address: TriedAddress }),
      success: BlockTrial,
      error,
    }),
    /** The customers who signed in from a network in the last 30 days, the latest first, and no more than ten. */
    HttpApiEndpoint.get("signedInFrom", "/blocks/sign-ins", {
      query: Schema.Struct({ network: Network }),
      success: Schema.Array(SignedInFrom),
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /** The networks that are never blocked, whatever happens there. */
    HttpApiEndpoint.get("trustedNetworks", "/trusted-networks", {
      success: Schema.Array(TrustedNetworkView),
      error,
    }),
    /** Never blocks a network from now on, not even after failed attempts to sign in. */
    HttpApiEndpoint.post("addTrustedNetwork", "/trusted-networks", {
      payload: TrustedNetworkInput,
      success: TrustedNetworkId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Has the blocks hold for a network again. */
    HttpApiEndpoint.delete("removeTrustedNetwork", "/trusted-networks/:id", {
      params: { id: TrustedNetworkId },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),

    /** How wsctl tells people from programs, and where. */
    HttpApiEndpoint.get("captcha", "/captcha", { success: CaptchaView, error }),
    /** How often people were asked in the last seven days to show that they are there, and how often they did. */
    HttpApiEndpoint.get("captchaFigures", "/captcha/figures", { success: CaptchaFigures, error }),
    /** Makes sure that a service has its keys. */
    HttpApiEndpoint.put("saveCaptcha", "/captcha", { payload: CaptchaInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** The states of the European Union and the untaxed parts of them for which there is no rule yet, and a name for it. */
    HttpApiEndpoint.get("unionTaxRules", "/tax-rules/european-union", { success: UnionProposal, error }),
    /** Adds a rule for each of them with a published rate, its own or that of one state for all, which it follows from then on. */
    HttpApiEndpoint.post("addUnionTaxRules", "/tax-rules/european-union", { payload: UnionRules, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
