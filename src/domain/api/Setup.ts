/** How wsctl is set up: servers, processors, registrars, currencies, taxes and the rules of the operator. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { BlockInput, BlockView } from "../Blocks.ts";
import { CaptchaInput, CaptchaView } from "../Captcha.ts";
import { CurrencyEdit, CurrencyInput, CurrencyView } from "../Currencies.ts";
import { NotFound, Refused } from "../Errors.ts";
import { BlockId, MailAccountId, ServerId, TaxRuleId } from "../Ids.ts";
import { MailAccountEdit, MailAccountInput, MailAccountView } from "../MailAccounts.ts";
import { MailDomainInput, MailDomainView } from "../MailDomains.ts";
import {
  AccessPointInput,
  AccessPointView,
  AuthorityView,
  GatewayName,
  GatewayView,
  ModuleInput,
  ModuleName,
  RegistrarInput,
  RegistrarView,
} from "../Modules.ts";
import { NextNumber, NumberChange } from "../Numbering.ts";
import { WaySettings, WayView } from "../Payments.ts";
import { PluginsView, Remains } from "../Plugins.ts";
import { Fingerprint, ServerConnection, ServerEdit, ServerGroup, ServerInput, ServerView } from "../Servers.ts";
import { SafeguardsChange, SettingsChange, SettingsForm } from "../Settings.ts";
import { TaxRuleInput, TaxRuleView, UnionProposal, UnionRules } from "../TaxRules.ts";
import { CurrencyCode, HostName } from "../Text.ts";
import { DocumentKind } from "../Vocabulary.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity, StaffInPerson } from "./Access.ts";

const error = [Refused, NotFound];
const server = { id: ServerId };
const mailAccount = { id: MailAccountId };
const currency = { code: CurrencyCode };
const taxRule = { id: TaxRuleId };
const block = { id: BlockId };

export class SetupApi extends HttpApiGroup.make("setup")
  .add(
    HttpApiEndpoint.get("settings", "/settings", { success: SettingsForm, error }),
    /** Saves the rules that are sent. The others stay as they are. */
    HttpApiEndpoint.put("saveSettings", "/settings", { payload: SettingsChange, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /**
     * The same for the rules that decide who gets in and which scripts of others run on the pages. Whoever could change
     * them could get in as anybody.
     */
    HttpApiEndpoint.put("saveSafeguards", "/settings/safeguards", { payload: SafeguardsChange, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),

    /** The next number of each kind of document that has numbers of its own. */
    HttpApiEndpoint.get("numbers", "/numbers", { success: Schema.Array(NextNumber), error }),
    /** Lets the numbers go on from a higher one. */
    HttpApiEndpoint.put("advanceNumber", "/numbers/:document", {
      params: { document: DocumentKind },
      payload: NumberChange,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),

    HttpApiEndpoint.get("servers", "/servers", { success: Schema.Array(ServerView), error }),
    HttpApiEndpoint.post("addServer", "/servers", { payload: ServerInput, success: ServerId, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    HttpApiEndpoint.get("server", "/servers/:id", { params: server, success: ServerView, error }),
    HttpApiEndpoint.put("editServer", "/servers/:id", { params: server, payload: ServerEdit, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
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
    HttpApiEndpoint.post("addMailAccount", "/mail-accounts", {
      payload: MailAccountInput,
      success: MailAccountId,
      error,
    })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    HttpApiEndpoint.get("mailAccount", "/mail-accounts/:id", { params: mailAccount, success: MailAccountView, error }),
    HttpApiEndpoint.put("editMailAccount", "/mail-accounts/:id", {
      params: mailAccount,
      payload: MailAccountEdit,
      error,
    })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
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
    /** Signs in once more, and sends a mail to whoever asks if wsctl sends from there. */
    HttpApiEndpoint.post("testMailAccount", "/mail-accounts/:id/tests", { params: mailAccount, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),

    /**
     * The plugins that the installation names, loaded or not, and what those that are gone left. A plugin that is
     * switched off is asked for nothing, and keeps its settings and records.
     */
    HttpApiEndpoint.get("plugins", "/plugins", { success: PluginsView, error }),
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
     * All payment providers and tax authorities that the plugins bring, registrars and access points, whether or not
     * they are in use. Their secrets are only named. One that is to be used is only saved if it works.
     */
    HttpApiEndpoint.get("gateways", "/gateways", { success: Schema.Array(GatewayView), error }),
    HttpApiEndpoint.put("saveGateway", "/gateways", { payload: ModuleInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** How customers see each way to pay, and in which currency it takes their money. */
    HttpApiEndpoint.get("ways", "/ways", { success: Schema.Array(WayView), error }),
    HttpApiEndpoint.put("saveWay", "/ways/:gateway", {
      params: { gateway: GatewayName },
      payload: WaySettings,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.get("registrars", "/registrars", { success: Schema.Array(RegistrarView), error }),
    HttpApiEndpoint.put("saveRegistrar", "/registrars", { payload: RegistrarInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),

    HttpApiEndpoint.get("authorities", "/tax-authorities", { success: Schema.Array(AuthorityView), error }),
    HttpApiEndpoint.put("saveAuthority", "/tax-authorities", { payload: ModuleInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    HttpApiEndpoint.get("accessPoints", "/access-points", { success: Schema.Array(AccessPointView), error }),
    HttpApiEndpoint.put("saveAccessPoint", "/access-points", { payload: AccessPointInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),

    /** The default one comes first. Everyone on the staff writes amounts in them. */
    HttpApiEndpoint.get("currencies", "/currencies", { success: Schema.Array(CurrencyView), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    HttpApiEndpoint.post("addCurrency", "/currencies", { payload: CurrencyInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.put("editCurrency", "/currencies/:code", {
      params: currency,
      payload: CurrencyEdit,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.delete("removeCurrency", "/currencies/:code", { params: currency, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** Makes it the default one, to which all rates refer. */
    HttpApiEndpoint.post("makeStandard", "/currencies/:code/default", { params: currency, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Takes the latest rates of the European Central Bank, and makes the prices anew if they follow them. */
    HttpApiEndpoint.post("takeRates", "/currencies/rates", { error }).annotate(NeedsOfStaff, "settings.change"),

    HttpApiEndpoint.get("taxRules", "/tax-rules", { success: Schema.Array(TaxRuleView), error }),
    HttpApiEndpoint.post("addTaxRule", "/tax-rules", { payload: TaxRuleInput, success: TaxRuleId, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.put("editTaxRule", "/tax-rules/:id", { params: taxRule, payload: TaxRuleInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.delete("removeTaxRule", "/tax-rules/:id", { params: taxRule, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),

    /** The networks from which nothing is answered, and those from which nobody signs in as staff for a while. */
    HttpApiEndpoint.get("blocks", "/blocks", { success: Schema.Array(BlockView), error }),
    HttpApiEndpoint.post("addBlock", "/blocks", { payload: BlockInput, success: BlockId, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.put("editBlock", "/blocks/:id", { params: block, payload: BlockInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.delete("removeBlock", "/blocks/:id", { params: block, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),

    HttpApiEndpoint.get("mailDomains", "/mail-domains", { success: Schema.Array(MailDomainView), error }),
    HttpApiEndpoint.post("addMailDomain", "/mail-domains", { payload: MailDomainInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.delete("removeMailDomain", "/mail-domains/:domain", {
      params: { domain: HostName },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),

    HttpApiEndpoint.get("captcha", "/captcha", { success: CaptchaView, error }),
    /** Makes sure that a service has its keys. */
    HttpApiEndpoint.put("saveCaptcha", "/captcha", { payload: CaptchaInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** The member states of the European Union for which there is no rule yet, and a name for them in every language. */
    HttpApiEndpoint.get("unionTaxRules", "/tax-rules/european-union", { success: UnionProposal, error }),
    /** Adds a rule for each of them with the rate that it publishes, which it follows from then on. */
    HttpApiEndpoint.post("addUnionTaxRules", "/tax-rules/european-union", { payload: UnionRules, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
