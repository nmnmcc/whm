/** How whm is set up: servers, processors, registrars, currencies, taxes and the rules of the operator. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { BlockInput, BlockView } from "../Blocks.ts";
import { CaptchaInput, CaptchaView } from "../Captcha.ts";
import { CurrencyEdit, CurrencyInput, CurrencyView } from "../Currencies.ts";
import { NotFound, Refused } from "../Errors.ts";
import { BlockId, ServerId, TaxRuleId } from "../Ids.ts";
import { MailDomainInput, MailDomainView } from "../MailDomains.ts";
import { GatewayInput, GatewayView, RegistrarInput, RegistrarView } from "../Modules.ts";
import { ServerEdit, ServerInput, ServerView } from "../Servers.ts";
import { Settings } from "../Settings.ts";
import { TaxRuleInput, TaxRuleView } from "../TaxRules.ts";
import { CurrencyCode, HostName } from "../Text.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const server = { id: ServerId };
const currency = { code: CurrencyCode };
const taxRule = { id: TaxRuleId };
const block = { id: BlockId };

export class SetupApi extends HttpApiGroup.make("setup")
  .add(
    HttpApiEndpoint.get("settings", "/settings", { success: Settings, error }),
    HttpApiEndpoint.put("saveSettings", "/settings", { payload: Settings, error }),

    HttpApiEndpoint.get("servers", "/servers", { success: Schema.Array(ServerView), error }),
    HttpApiEndpoint.post("addServer", "/servers", { payload: ServerInput, success: ServerId, error }),
    HttpApiEndpoint.get("server", "/servers/:id", { params: server, success: ServerView, error }),
    HttpApiEndpoint.put("editServer", "/servers/:id", { params: server, payload: ServerEdit, error }),
    HttpApiEndpoint.delete("removeServer", "/servers/:id", { params: server, error }),
    /** Finds out whether the panel can be reached and lets whm in. */
    HttpApiEndpoint.post("testServer", "/servers/:id/tests", { params: server, error }),

    /** All processors and registrars that there are, whether or not they are in use. Their secrets are only named. */
    HttpApiEndpoint.get("gateways", "/gateways", { success: Schema.Array(GatewayView), error }),
    HttpApiEndpoint.put("saveGateway", "/gateways", { payload: GatewayInput, error }),
    HttpApiEndpoint.get("registrars", "/registrars", { success: Schema.Array(RegistrarView), error }),
    HttpApiEndpoint.put("saveRegistrar", "/registrars", { payload: RegistrarInput, error }),

    /** The default one comes first. Everyone on the staff writes amounts in them. */
    HttpApiEndpoint.get("currencies", "/currencies", { success: Schema.Array(CurrencyView), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    HttpApiEndpoint.post("addCurrency", "/currencies", { payload: CurrencyInput, error }),
    HttpApiEndpoint.put("editCurrency", "/currencies/:code", { params: currency, payload: CurrencyEdit, error }),
    HttpApiEndpoint.delete("removeCurrency", "/currencies/:code", { params: currency, error }),
    /** Makes it the default one, to which all rates refer. */
    HttpApiEndpoint.post("makeStandard", "/currencies/:code/default", { params: currency, error }),

    HttpApiEndpoint.get("taxRules", "/tax-rules", { success: Schema.Array(TaxRuleView), error }),
    HttpApiEndpoint.post("addTaxRule", "/tax-rules", { payload: TaxRuleInput, success: TaxRuleId, error }),
    HttpApiEndpoint.put("editTaxRule", "/tax-rules/:id", { params: taxRule, payload: TaxRuleInput, error }),
    HttpApiEndpoint.delete("removeTaxRule", "/tax-rules/:id", { params: taxRule, error }),

    /** The networks from which nothing is answered, and those from which nobody signs in as staff for a while. */
    HttpApiEndpoint.get("blocks", "/blocks", { success: Schema.Array(BlockView), error }),
    HttpApiEndpoint.post("addBlock", "/blocks", { payload: BlockInput, success: BlockId, error }),
    HttpApiEndpoint.put("editBlock", "/blocks/:id", { params: block, payload: BlockInput, error }),
    HttpApiEndpoint.delete("removeBlock", "/blocks/:id", { params: block, error }),

    HttpApiEndpoint.get("mailDomains", "/mail-domains", { success: Schema.Array(MailDomainView), error }),
    HttpApiEndpoint.post("addMailDomain", "/mail-domains", { payload: MailDomainInput, error }),
    HttpApiEndpoint.delete("removeMailDomain", "/mail-domains/:domain", { params: { domain: HostName }, error }),

    HttpApiEndpoint.get("captcha", "/captcha", { success: CaptchaView, error }),
    /** Makes sure that a service has its keys. */
    HttpApiEndpoint.put("saveCaptcha", "/captcha", { payload: CaptchaInput, error }),
  )
  .annotate(NeedsOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
