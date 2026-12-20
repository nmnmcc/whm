/** Every panel, registrar and payment processor that whm speaks to, and how it asks servers whether they work. */
import { Effect, Layer } from "effect";

import { dialing } from "./Dialing.ts";
import { Gateways } from "./Gateway.ts";
import { banktransfer } from "./gateways/BankTransfer.ts";
import { paypal } from "./gateways/PayPal.ts";
import { stripe } from "./gateways/Stripe.ts";
import { Panels } from "./Panel.ts";
import { cpanel } from "./panels/CPanel.ts";
import { directadmin } from "./panels/DirectAdmin.ts";
import { plesk } from "./panels/Plesk.ts";
import { proxmox } from "./panels/Proxmox.ts";
import { Probe } from "./Probe.ts";
import { Registrars } from "./Registrar.ts";
import { namecheap } from "./registrars/Namecheap.ts";
import { namesilo } from "./registrars/NameSilo.ts";
import { resellerclub } from "./registrars/ResellerClub.ts";

export const layer = Layer.mergeAll(
  Layer.effect(Panels, Effect.all({ cpanel, directadmin, plesk, proxmox })),
  Layer.effect(Registrars, Effect.all({ namecheap, namesilo, resellerclub })),
  Layer.effect(Gateways, Effect.all({ banktransfer, paypal, stripe })),
  Layer.effect(Probe, dialing),
);
