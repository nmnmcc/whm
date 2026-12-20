/** Every panel, registrar, payment processor and tax authority that wsctl speaks to. */
import { Effect, Layer } from "effect";

import { hmrc } from "./authorities/Hmrc.ts";
import { tedb } from "./authorities/Tedb.ts";
import { vies } from "./authorities/Vies.ts";
import { Authorities } from "./Authority.ts";
import { Gateways } from "./Gateway.ts";
import { banktransfer } from "./gateways/BankTransfer.ts";
import { paypal } from "./gateways/PayPal.ts";
import { stripe } from "./gateways/Stripe.ts";
import { Panels } from "./Panel.ts";
import { cpanel } from "./panels/CPanel.ts";
import { directadmin } from "./panels/DirectAdmin.ts";
import { hetzner } from "./panels/Hetzner.ts";
import { plesk } from "./panels/Plesk.ts";
import { proxmox } from "./panels/Proxmox.ts";
import { pterodactyl } from "./panels/Pterodactyl.ts";
import { solusvm2 } from "./panels/SolusVm2.ts";
import { virtualizor } from "./panels/Virtualizor.ts";
import { Registrars } from "./Registrar.ts";
import { namecheap } from "./registrars/Namecheap.ts";
import { namesilo } from "./registrars/NameSilo.ts";
import { resellerclub } from "./registrars/ResellerClub.ts";
import { StandardRates } from "./StandardRates.ts";

export const layer = Layer.mergeAll(
  Layer.effect(
    Panels,
    Effect.all({ cpanel, directadmin, plesk, proxmox, virtualizor, solusvm2, hetzner, pterodactyl }),
  ),
  Layer.effect(Registrars, Effect.all({ namecheap, namesilo, resellerclub })),
  Layer.effect(Gateways, Effect.all({ banktransfer, paypal, stripe })),
  Layer.effect(Authorities, Effect.all({ hmrc, vies })),
  Layer.effect(StandardRates, tedb),
);
