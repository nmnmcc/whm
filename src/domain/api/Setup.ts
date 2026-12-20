/** How whm is set up: servers, processors, registrars, currencies, taxes and the rules of the operator. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CurrencyEdit, CurrencyInput, CurrencyView } from "../Currencies.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ServerId, TaxRuleId } from "../Ids.ts";
import { AuthorityInput, AuthorityView, GatewayInput, GatewayView, RegistrarInput, RegistrarView } from "../Modules.ts";
import { ServerEdit, ServerInput, ServerView } from "../Servers.ts";
import { Settings } from "../Settings.ts";
import { TaxRuleInput, TaxRuleView, UnionProposal, UnionRules } from "../TaxRules.ts";
import { CurrencyCode } from "../Text.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const server = { id: ServerId };
const currency = { code: CurrencyCode };
const taxRule = { id: TaxRuleId };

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

    /** All processors, registrars and tax authorities that there are, whether or not they are in use. Their secrets are only named. */
    HttpApiEndpoint.get("gateways", "/gateways", { success: Schema.Array(GatewayView), error }),
    HttpApiEndpoint.put("saveGateway", "/gateways", { payload: GatewayInput, error }),
    HttpApiEndpoint.get("registrars", "/registrars", { success: Schema.Array(RegistrarView), error }),
    HttpApiEndpoint.put("saveRegistrar", "/registrars", { payload: RegistrarInput, error }),

    HttpApiEndpoint.get("authorities", "/tax-authorities", { success: Schema.Array(AuthorityView), error }),
    HttpApiEndpoint.put("saveAuthority", "/tax-authorities", { payload: AuthorityInput, error }),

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
    /** The member states of the European Union for which there is no rule yet, and a name for them in every language. */
    HttpApiEndpoint.get("unionTaxRules", "/tax-rules/european-union", { success: UnionProposal, error }),
    /** Adds a rule for each of them with the rate that it publishes, which it follows from then on. */
    HttpApiEndpoint.post("addUnionTaxRules", "/tax-rules/european-union", { payload: UnionRules, error }),
  )
  .annotate(NeedsOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
