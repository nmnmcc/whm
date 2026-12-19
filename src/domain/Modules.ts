/**
 * The outside systems whm speaks to, and what each of them has to be told.
 * Forms are drawn from these schemas, and what is stored is checked by them.
 */
import { Schema } from "effect";

import { Line, OptionalLine } from "./Text.ts";
import { TranslatedBody } from "./Translated.ts";

/** A secret of the operator at another system. It is stored sealed and never shown again. */
export const Secret = Schema.Redacted(Schema.NonEmptyString);

const Whole = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));

/** Panels and hypervisors, with what a product tells them about its accounts. */
export const panels = {
  cpanel: {
    label: "cPanel & WHM",
    settings: Schema.Struct({ package: Line, dedicatedIp: Schema.Boolean, reseller: Schema.Boolean }),
  },
  directadmin: { label: "DirectAdmin", settings: Schema.Struct({ package: Line, ip: OptionalLine }) },
  plesk: { label: "Plesk", settings: Schema.Struct({ plan: Line, ip: OptionalLine }) },
  proxmox: {
    label: "Proxmox VE",
    settings: Schema.Struct({
      node: Line,
      guest: Schema.Literals(["lxc", "qemu"]),
      /** The template volume of containers. */
      template: OptionalLine,
      /** The ID of the virtual machine to clone. */
      clone: Schema.NullOr(Whole),
      cores: Whole,
      memoryMegabytes: Whole,
      /** Virtual machines keep the disk of their template. */
      diskGigabytes: Whole,
      storage: Line,
      bridge: Line,
      /** Whether the template of a virtual machine has a drive for cloud-init. */
      cloudInit: Schema.Boolean,
      start: Schema.Boolean,
    }),
  },
} as const;

/** Companies that register domains. */
export const registrars = {
  namecheap: {
    label: "Namecheap",
    settings: Schema.Struct({
      apiUser: Line,
      apiKey: Secret,
      /** The account that the commands act on, if it is not that of the API user. */
      account: OptionalLine,
      /** The address of this installation that the registrar lets in. */
      clientIp: Line,
      sandbox: Schema.Boolean,
    }),
  },
  namesilo: { label: "NameSilo", settings: Schema.Struct({ apiKey: Secret, sandbox: Schema.Boolean }) },
  resellerclub: {
    label: "ResellerClub",
    settings: Schema.Struct({ resellerId: Line, apiKey: Secret, customerId: Line, sandbox: Schema.Boolean }),
  },
} as const;

/** Ways to pay. */
export const gateways = {
  banktransfer: { label: "", settings: Schema.Struct({ instructions: TranslatedBody }) },
  paypal: {
    label: "PayPal",
    settings: Schema.Struct({ clientId: Line, secret: Secret, webhookId: Line, sandbox: Schema.Boolean }),
  },
  stripe: {
    label: "Stripe",
    settings: Schema.Struct({ secretKey: Secret, webhookSecret: Secret, saveCards: Schema.Boolean }),
  },
} as const;

export const PanelName = Schema.Literals(["cpanel", "directadmin", "plesk", "proxmox"]);
export type PanelName = typeof PanelName.Type;
export const RegistrarName = Schema.Literals(["namecheap", "namesilo", "resellerclub"]);
export type RegistrarName = typeof RegistrarName.Type;
export const GatewayName = Schema.Literals(["banktransfer", "paypal", "stripe"]);
export type GatewayName = typeof GatewayName.Type;

export type PanelSettings<Name extends PanelName> = (typeof panels)[Name]["settings"]["Type"];
export type RegistrarSettings<Name extends RegistrarName> = (typeof registrars)[Name]["settings"]["Type"];
export type GatewaySettings<Name extends GatewayName> = (typeof gateways)[Name]["settings"]["Type"];

type Keys<Kind extends Record<string, { readonly settings: { readonly fields: object } }>> = {
  [Name in keyof Kind]: keyof Kind[Name]["settings"]["fields"];
}[keyof Kind];

/** Every setting of every module, each of which has a label in every language. */
export type SettingName = Keys<typeof panels> | Keys<typeof registrars> | Keys<typeof gateways>;
