import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Blocks from "../Blocks.ts";
import * as Captcha from "../Captcha.ts";
import * as Connections from "../Connections.ts";
import * as Currencies from "../Currencies.ts";
import * as EinvoiceFormats from "../EinvoiceFormats.ts";
import * as Failures from "../Failures.ts";
import { keeperOf } from "../mail/Keeper.ts";
import * as MailAccounts from "../MailAccounts.ts";
import * as MailSending from "../MailSending.ts";
import * as Modules from "../Modules.ts";
import * as Network from "../Network.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OwnAmounts from "../OwnAmounts.ts";
import * as Plugins from "../Plugins.ts";
import * as Provisioning from "../Provisioning.ts";
import * as Retention from "../Retention.ts";
import * as SecondSteps from "../SecondSteps.ts";
import * as Sequences from "../Sequences.ts";
import * as Servers from "../Servers.ts";
import * as ServerServices from "../ServerServices.ts";
import * as Settings from "../Settings.ts";
import * as SetupState from "../SetupState.ts";
import * as SiteClosings from "../SiteClosings.ts";
import * as Systems from "../Systems.ts";
import * as TaxRules from "../TaxRules.ts";
import * as Ways from "../Ways.ts";
import * as Websites from "../Websites.ts";
import { explained } from "./Elsewhere.ts";

export const SetupLive = HttpApiBuilder.group(Api, "setup", (handlers) =>
  handlers.handleAll({
    state: () => inquiry(SetupState.view),
    settings: () => inquiry(Settings.view),
    secondSteps: () => inquiry(SecondSteps.shares),
    websites: () => inquiry(Websites.list),
    retention: () => inquiry(Retention.view),
    siteClosings: () => inquiry(SiteClosings.view),
    saveSiteClosing: ({ payload }) => operation(SiteClosings.save(payload)),
    openSite: () => operation(SiteClosings.end()),
    einvoiceFormats: () => inquiry(EinvoiceFormats.list),
    saveSettings: ({ payload }) => operation(Settings.save(payload)),
    saveSafeguards: ({ payload }) => operation(Settings.save(payload)),
    settingsDraft: () => inquiry(Settings.drafted),
    draftSettings: ({ payload }) => operation(Settings.draft(payload)),
    draftSafeguards: ({ payload }) => operation(Settings.draft(payload)),
    undoDraft: ({ params }) => operation(Settings.undo(params.rule)),
    discardDraft: () => operation(Settings.undo(null)),
    settingsVersions: ({ query }) => inquiry(Settings.versions(query)),
    settingsVersion: ({ params }) => inquiry(Settings.version(params.number)),

    numbers: () => inquiry(Sequences.all()),
    editNumbers: ({ params, payload }) => operation(Sequences.edit(params.document, payload)),
    stopNumbers: ({ params }) => operation(Sequences.stop(params.document)),

    servers: () => inquiry(Servers.list),
    addServer: ({ payload }) => operation(Servers.add(payload)),
    tryServer: ({ payload }) => explained(Provisioning.tryOut(payload)),
    server: ({ params }) => inquiry(Servers.view(params.id)),
    serverState: ({ params }) =>
      inquiry(
        Effect.all({
          systems: Systems.ofServer(params.id),
          failures: Failures.countAt(params.id),
          issues: Network.issuesOf(params.id),
        }),
      ),
    serverServices: ({ params }) => inquiry(ServerServices.byProduct(params.id)),
    serverStorage: ({ params }) => inquiry(ServerServices.fullest(params.id)),
    editServer: ({ params, payload }) => operation(Servers.edit(params.id, payload)),
    removeServer: ({ params }) => operation(Servers.remove(params.id)),
    enterServer: ({ params }) => explained(Provisioning.enter(params.id)),
    serverGroups: () => inquiry(Servers.groups),
    saveServerGroup: ({ payload }) => operation(Servers.saveGroup(payload)),
    serverConnection: ({ params }) => Provisioning.connection(params.id),
    trustCertificate: ({ params, payload }) => operation(Servers.trust(params.id, payload.certificate)),

    mailAccounts: () => inquiry(MailAccounts.list),
    addMailAccount: ({ payload }) => explained(MailAccounts.add(payload)),
    mailKeeper: ({ query }) => inquiry(keeperOf(query.address)),
    mailAccount: ({ params }) => inquiry(Connections.mail(params.id)),
    editMailAccount: ({ params, payload }) => explained(MailAccounts.edit(params.id, payload)),
    removeMailAccount: ({ params }) => operation(MailAccounts.remove(params.id)),
    askConsent: ({ params }) => explained(inquiry(MailAccounts.ask(params.id))),
    mailSending: () => inquiry(MailSending.state),
    switchMails: ({ payload }) => operation(MailSending.switchTo(payload.on)),
    testMails: () => explained(inquiry(MailSending.test)),

    plugins: () => inquiry(Plugins.list),
    switchPlugin: ({ params, payload }) => Plugins.switchTo(params.name, payload.enabled),
    forgetRemains: ({ params }) => Plugins.forget(params),

    gateways: () => inquiry(Modules.gatewayList),
    ways: () => inquiry(Ways.list),
    arrangeWays: ({ payload }) => operation(Ways.arrange(payload)),
    saveWay: ({ params, payload }) => operation(Ways.save(params.gateway, payload)),
    panels: () => inquiry(Modules.panelList),
    registrars: () => inquiry(Modules.registrarList),

    authorities: () => inquiry(Modules.authorityList),
    accessPoints: () => inquiry(Modules.accessPointList),

    currencies: () => inquiry(Currencies.list),
    addCurrency: ({ payload }) => operation(Currencies.add(payload)),
    editCurrency: ({ params, payload }) => operation(Currencies.edit(params.code, payload)),
    removeCurrency: ({ params }) => operation(Currencies.remove(params.code)),
    makeStandard: ({ params }) => operation(Currencies.makeStandard(params.code)),
    exchange: () => inquiry(Currencies.exchangeView),
    ownAmounts: () => inquiry(OwnAmounts.counts),
    lookUpRates: () => explained(Currencies.lookUp),
    takeRates: () => operation(Currencies.takeRates),

    taxRules: () => inquiry(TaxRules.list),
    addTaxRule: ({ payload }) => explained(TaxRules.add(payload)),
    editTaxRule: ({ params, payload }) => explained(TaxRules.edit(params.id, payload)),
    removeTaxRule: ({ params }) => operation(TaxRules.remove(params.id)),

    blocks: () => inquiry(Blocks.list),
    addBlock: ({ payload }) => operation(Blocks.add(payload)),
    editBlock: ({ params, payload }) => operation(Blocks.edit(params.id, payload)),
    removeBlock: ({ params }) => operation(Blocks.remove(params.id)),
    tryAddress: ({ query }) => inquiry(Blocks.trial(query.address)),
    signedInFrom: ({ query }) => inquiry(Blocks.signedInFrom(query.network)),
    trustedNetworks: () => inquiry(Blocks.trustedList),
    addTrustedNetwork: ({ payload }) => operation(Blocks.trust(payload)),
    removeTrustedNetwork: ({ params }) => operation(Blocks.distrust(params.id)),
    captcha: () => inquiry(Captcha.view),
    captchaFigures: () => inquiry(Captcha.figures),
    saveCaptcha: ({ payload }) => operation(Captcha.save(payload)),
    unionTaxRules: () => inquiry(TaxRules.unionProposal),
    addUnionTaxRules: ({ payload }) => explained(TaxRules.addUnion(payload)),
  }),
);
