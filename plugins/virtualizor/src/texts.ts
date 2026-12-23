/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { virtualizor: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Virtualizor",
    about: "Virtual machines",
    access: {
      user: {
        name: { label: "API key", hint: "API Credentials › List API Pairs" },
        secret: { label: "API password" },
      },
    },
    settings: {
      planId: {
        label: "Plan ID",
      },
      osId: { label: "Operating system ID" },
      serverId: { label: "Server ID", hint: "0: the master" },
      ips: { label: "IPv4 addresses" },
      cores: { label: "CPU cores", hint: "Empty: from the plan" },
      memoryMegabytes: { label: "Memory (MB)", hint: "Empty: from the plan" },
    },
  }),
  "zh-Hans": words({
    label: "Virtualizor",
    about: "虚拟机",
    access: {
      user: {
        name: { label: "API 密钥" },
        secret: { label: "API 密码" },
      },
    },
    settings: {
      planId: { label: "方案 ID" },
      osId: { label: "操作系统 ID" },
      serverId: { label: "服务器 ID", hint: "0：主服务器" },
      ips: { label: "IPv4 地址数" },
      cores: { label: "CPU 核心数", hint: "留空：按套餐" },
      memoryMegabytes: { label: "内存（MB）", hint: "留空：按套餐" },
    },
  }),
  "zh-Hant": words({
    label: "Virtualizor",
    about: "虛擬機器",
    access: {
      user: {
        name: { label: "API 金鑰" },
        secret: { label: "API 密碼" },
      },
    },
    settings: {
      planId: { label: "方案 ID" },
      osId: { label: "作業系統 ID" },
      serverId: { label: "伺服器 ID", hint: "0：主伺服器" },
      ips: { label: "IPv4 位址數" },
      cores: { label: "CPU 核心數", hint: "留空：依方案" },
      memoryMegabytes: { label: "記憶體（MB）", hint: "留空：依方案" },
    },
  }),
  ja: words({
    label: "Virtualizor",
    about: "仮想マシン",
    access: {
      user: {
        name: { label: "API キー" },
        secret: { label: "API パスワード" },
      },
    },
    settings: {
      planId: {
        label: "プラン ID",
      },
      osId: { label: "OS の ID" },
      serverId: { label: "サーバー ID", hint: "0：マスター" },
      ips: { label: "IPv4 アドレス数" },
      cores: { label: "CPU コア数", hint: "空欄：プランの値" },
      memoryMegabytes: { label: "メモリ（MB）", hint: "空欄：プランの値" },
    },
  }),
  de: words({
    label: "Virtualizor",
    about: "Virtuelle Maschinen",
    access: {
      user: {
        name: { label: "API-Schlüssel" },
        secret: { label: "API-Passwort" },
      },
    },
    settings: {
      planId: {
        label: "Plan-ID",
      },
      osId: {
        label: "Betriebssystem-ID",
      },
      serverId: { label: "Server-ID", hint: "0: der Master" },
      ips: { label: "IPv4-Adressen" },
      cores: { label: "CPU-Kerne", hint: "Leer: aus dem Tarif" },
      memoryMegabytes: {
        label: "Arbeitsspeicher (MB)",
        hint: "Leer: aus dem Tarif",
      },
    },
  }),
  fr: words({
    label: "Virtualizor",
    about: "Machines virtuelles",
    access: {
      user: {
        name: { label: "Clé d’API" },
        secret: { label: "Mot de passe d’API" },
      },
    },
    settings: {
      planId: {
        label: "Identifiant du plan",
      },
      osId: {
        label: "Identifiant du système d’exploitation",
      },
      serverId: {
        label: "Identifiant du serveur",
        hint: "0 : le serveur maître",
      },
      ips: { label: "Adresses IPv4" },
      cores: { label: "Cœurs de processeur", hint: "Vide : selon le forfait" },
      memoryMegabytes: { label: "Mémoire (Mo)", hint: "Vide : selon le forfait" },
    },
  }),
  "pt-BR": words({
    label: "Virtualizor",
    about: "Máquinas virtuais",
    access: {
      user: {
        name: { label: "Chave de API" },
        secret: { label: "Senha da API" },
      },
    },
    settings: {
      planId: {
        label: "ID do plano",
      },
      osId: {
        label: "ID do sistema operacional",
      },
      serverId: {
        label: "ID do servidor",
        hint: "0: o servidor mestre",
      },
      ips: { label: "Endereços IPv4" },
      cores: { label: "Núcleos de CPU", hint: "Vazio: conforme o plano" },
      memoryMegabytes: { label: "Memória (MB)", hint: "Vazio: conforme o plano" },
    },
  }),
});
