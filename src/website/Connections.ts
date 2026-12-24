/** What wsctl speaks to, for the first page. The plugins themselves say what each of them is called in a language. */
import { Array, Effect, Record, String } from "effect";

import type { Format } from "#domain/Electronic";
import type { Language } from "#domain/Language";
import { labelOf } from "#server/Modules";
import { bundled } from "#server/plugins/Bundled";
import { brought } from "#server/plugins/Loader";

import type { Connection } from "./Texts.ts";

/** By the names of what the plugins bring, those first that most people look for. */
const plugins: Readonly<Record<Connection, ReadonlyArray<string>>> = {
  panels: ["cpanel", "directadmin", "plesk", "enhance", "hestiacp", "interworx", "virtualmin"],
  machines: ["proxmox", "virtualizor", "solusvm1", "solusvm2", "hetzner", "pterodactyl"],
  payments: ["stripe", "paypal", "mollie", "authorizenet", "gocardless", "alipay", "wechat-pay", "unionpay"],
  domains: ["namecheap", "namesilo", "resellerclub"],
  taxes: ["vies", "hmrc"],
};

/** The forms of an electronic invoice are no plugins. wsctl writes them itself. */
const invoices: Readonly<Record<Exclude<Format, "pdf">, string>> = {
  xrechnung: "XRechnung",
  facturx: "Factur-X",
  peppol: "Peppol",
};

const labels = Record.fromIterableWith(brought(bundled), ({ label, name }) => [name, label]);

/** What has several versions is named once. */
const withoutVersion = String.replace(/ \d+$/, "");

/** Nothing comes out if a plugin is gone, so that no page is made with its name. */
export const connectionsIn = (language: Language) =>
  Effect.all(
    Record.map(plugins, (names, connection) =>
      Effect.map(
        Effect.forEach(names, (name) =>
          Effect.map(Effect.fromNullishOr(labels[name]), (label) => withoutVersion(labelOf(label, name, language))),
        ),
        (named) => [...Array.dedupe(named), ...(connection === "taxes" ? Record.values(invoices) : [])],
      ),
    ),
  );
