/** Virtual machines and containers of Proxmox VE. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

import { proxmox } from "./Proxmox.ts";
import { texts } from "./texts.ts";

export default Plugin.make({ name: "proxmox", texts, provides: { panels: { proxmox } } });
