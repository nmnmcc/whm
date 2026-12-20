import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Blocks from "../Blocks.ts";
import * as Captcha from "../Captcha.ts";
import * as Currencies from "../Currencies.ts";
import * as MailDomains from "../MailDomains.ts";
import * as Modules from "../Modules.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Provisioning from "../Provisioning.ts";
import * as Servers from "../Servers.ts";
import * as Settings from "../Settings.ts";
import * as TaxRules from "../TaxRules.ts";
import { explained } from "./Elsewhere.ts";

export const SetupLive = HttpApiBuilder.group(Api, "setup", (handlers) =>
  handlers.handleAll({
    settings: () => inquiry(Settings.view),
    saveSettings: ({ payload }) => operation(Settings.save(payload)),

    servers: () => inquiry(Servers.list),
    addServer: ({ payload }) => operation(Servers.add(payload)),
    server: ({ params }) => inquiry(Servers.view(params.id)),
    editServer: ({ params, payload }) => operation(Servers.edit(params.id, payload)),
    removeServer: ({ params }) => operation(Servers.remove(params.id)),
    testServer: ({ params }) => explained(Provisioning.test(params.id)),

    gateways: () => inquiry(Modules.gatewayList),
    saveGateway: ({ payload }) => operation(Modules.saveGateway(payload)),
    registrars: () => inquiry(Modules.registrarList),
    saveRegistrar: ({ payload }) => operation(Modules.saveRegistrar(payload)),

    currencies: () => inquiry(Currencies.list),
    addCurrency: ({ payload }) => operation(Currencies.add(payload)),
    editCurrency: ({ params, payload }) => operation(Currencies.edit(params.code, payload)),
    removeCurrency: ({ params }) => operation(Currencies.remove(params.code)),
    makeStandard: ({ params }) => operation(Currencies.makeStandard(params.code)),

    taxRules: () => inquiry(TaxRules.list),
    addTaxRule: ({ payload }) => operation(TaxRules.add(payload)),
    editTaxRule: ({ params, payload }) => operation(TaxRules.edit(params.id, payload)),
    removeTaxRule: ({ params }) => operation(TaxRules.remove(params.id)),

    blocks: () => inquiry(Blocks.list),
    addBlock: ({ payload }) => operation(Blocks.add(payload)),
    editBlock: ({ params, payload }) => operation(Blocks.edit(params.id, payload)),
    removeBlock: ({ params }) => operation(Blocks.remove(params.id)),
    mailDomains: () => inquiry(MailDomains.list),
    addMailDomain: ({ payload }) => operation(MailDomains.add(payload)),
    removeMailDomain: ({ params }) => operation(MailDomains.remove(params.domain)),
    captcha: () => inquiry(Captcha.view),
    saveCaptcha: ({ payload }) => operation(Captcha.save(payload)),
  }),
);
