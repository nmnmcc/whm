/**
 * Every panel, registrar, payment processor, tax authority and access point to
 * Peppol that wsctl speaks to, and how it asks servers whether they work.
 */
import { Effect, Layer } from "effect";

import { AccessPoints } from "./AccessPoint.ts";
import { einvoicebe } from "./accessPoints/EInvoiceBe.ts";
import { ecb } from "./authorities/Ecb.ts";
import { hmrc } from "./authorities/Hmrc.ts";
import { tedb } from "./authorities/Tedb.ts";
import { vies } from "./authorities/Vies.ts";
import { Authorities } from "./Authority.ts";
import { dialing } from "./Dialing.ts";
import { ExchangeRates } from "./ExchangeRates.ts";
import { Gateways } from "./Gateway.ts";
import { authorizenet } from "./gateways/AuthorizeNet.ts";
import { banktransfer } from "./gateways/BankTransfer.ts";
import { gocardless } from "./gateways/GoCardless.ts";
import { mollie } from "./gateways/Mollie.ts";
import { paypal } from "./gateways/PayPal.ts";
import { stripe } from "./gateways/Stripe.ts";
import { Panels } from "./Panel.ts";
import { cpanel } from "./panels/CPanel.ts";
import { directadmin } from "./panels/DirectAdmin.ts";
import { enhance } from "./panels/Enhance.ts";
import { hestiacp } from "./panels/HestiaCP.ts";
import { hetzner } from "./panels/Hetzner.ts";
import { interworx } from "./panels/InterWorx.ts";
import { plesk } from "./panels/Plesk.ts";
import { proxmox } from "./panels/Proxmox.ts";
import { pterodactyl } from "./panels/Pterodactyl.ts";
import { solusvm1 } from "./panels/SolusVm1.ts";
import { solusvm2 } from "./panels/SolusVm2.ts";
import { virtualizor } from "./panels/Virtualizor.ts";
import { virtualmin } from "./panels/Virtualmin.ts";
import { Probe } from "./Probe.ts";
import { Registrars } from "./Registrar.ts";
import { namecheap } from "./registrars/Namecheap.ts";
import { namesilo } from "./registrars/NameSilo.ts";
import { resellerclub } from "./registrars/ResellerClub.ts";
import { StandardRates } from "./StandardRates.ts";

export const layer = Layer.mergeAll(
  Layer.effect(
    Panels,
    Effect.all({
      cpanel,
      directadmin,
      enhance,
      hestiacp,
      hetzner,
      interworx,
      plesk,
      proxmox,
      pterodactyl,
      solusvm1,
      solusvm2,
      virtualizor,
      virtualmin,
    }),
  ),
  Layer.effect(Registrars, Effect.all({ namecheap, namesilo, resellerclub })),
  Layer.effect(Gateways, Effect.all({ authorizenet, banktransfer, gocardless, mollie, paypal, stripe })),
  Layer.effect(Probe, dialing),
  Layer.effect(Authorities, Effect.all({ hmrc, vies })),
  Layer.effect(AccessPoints, Effect.all({ einvoicebe })),
  Layer.effect(StandardRates, tedb),
  Layer.effect(ExchangeRates, ecb),
);
