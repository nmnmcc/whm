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
        name: { label: "API key", hint: "In Virtualizor under API Credentials > List API Pairs." },
        secret: { label: "API password" },
      },
    },
    settings: {
      planId: {
        label: "Plan ID",
        hint: "The plan in Virtualizor. A machine gets from it everything that the product does not set.",
      },
      osId: { label: "Operating system ID", hint: "The OS template from which machines are made and reinstalled." },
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
        name: { label: "API 密钥", hint: "位于 Virtualizor 的 API Credentials > List API Pairs。" },
        secret: { label: "API 密码" },
      },
    },
    settings: {
      planId: { label: "方案 ID", hint: "Virtualizor 中的方案。产品未设置的各项均取自该方案。" },
      osId: { label: "操作系统 ID", hint: "用于创建和重装机器的操作系统模板。" },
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
        name: { label: "API 金鑰", hint: "位於 Virtualizor 的 API Credentials > List API Pairs。" },
        secret: { label: "API 密碼" },
      },
    },
    settings: {
      planId: { label: "方案 ID", hint: "Virtualizor 中的方案。產品未設定的各項均取自該方案。" },
      osId: { label: "作業系統 ID", hint: "用於建立及重新安裝機器的作業系統範本。" },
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
        name: { label: "API キー", hint: "Virtualizor の API Credentials > List API Pairs にあります。" },
        secret: { label: "API パスワード" },
      },
    },
    settings: {
      planId: {
        label: "プラン ID",
        hint: "Virtualizor のプランです。商品で設定していない項目は、すべてこのプランから取られます。",
      },
      osId: { label: "OS の ID", hint: "マシンの作成と再インストールに使う OS テンプレートです。" },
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
        name: { label: "API-Schlüssel", hint: "In Virtualizor unter API Credentials > List API Pairs." },
        secret: { label: "API-Passwort" },
      },
    },
    settings: {
      planId: {
        label: "Plan-ID",
        hint: "Der Plan in Virtualizor. Eine Maschine erhält daraus alles, was das Produkt nicht festlegt.",
      },
      osId: {
        label: "Betriebssystem-ID",
        hint: "Die Betriebssystemvorlage, aus der Maschinen erstellt und neu installiert werden.",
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
        name: { label: "Clé d’API", hint: "Dans Virtualizor, sous API Credentials > List API Pairs." },
        secret: { label: "Mot de passe d’API" },
      },
    },
    settings: {
      planId: {
        label: "Identifiant du plan",
        hint: "Le plan dans Virtualizor. Une machine en reçoit tout ce que le produit ne définit pas.",
      },
      osId: {
        label: "Identifiant du système d’exploitation",
        hint: "Le modèle de système d’exploitation à partir duquel les machines sont créées et réinstallées.",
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
        name: { label: "Chave de API", hint: "No Virtualizor, em API Credentials > List API Pairs." },
        secret: { label: "Senha da API" },
      },
    },
    settings: {
      planId: {
        label: "ID do plano",
        hint: "O plano no Virtualizor. A máquina recebe dele tudo o que o produto não define.",
      },
      osId: {
        label: "ID do sistema operacional",
        hint: "O modelo de sistema operacional com o qual as máquinas são criadas e reinstaladas.",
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
