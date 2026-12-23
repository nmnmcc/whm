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
    about: "Sets up virtual machines with Virtualizor.",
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
      serverId: { label: "Server ID", hint: "The server on which machines are made. The master is 0." },
      ips: { label: "IPv4 addresses" },
      cores: { label: "CPU cores", hint: "Leave it empty to take it from the plan." },
      memoryMegabytes: { label: "Memory (MB)", hint: "Leave it empty to take it from the plan." },
    },
  }),
  "zh-Hans": words({
    label: "Virtualizor",
    about: "使用 Virtualizor 创建虚拟机。",
    access: {
      user: {
        name: { label: "API 密钥", hint: "位于 Virtualizor 的 API Credentials > List API Pairs。" },
        secret: { label: "API 密码" },
      },
    },
    settings: {
      planId: { label: "方案 ID", hint: "Virtualizor 中的方案。产品未设置的各项均取自该方案。" },
      osId: { label: "操作系统 ID", hint: "用于创建和重装机器的操作系统模板。" },
      serverId: { label: "服务器 ID", hint: "新机器所在的服务器。主服务器为 0。" },
      ips: { label: "IPv4 地址数" },
      cores: { label: "CPU 核心数", hint: "留空则使用方案中的值。" },
      memoryMegabytes: { label: "内存（MB）", hint: "留空则使用方案中的值。" },
    },
  }),
  "zh-Hant": words({
    label: "Virtualizor",
    about: "使用 Virtualizor 建立虛擬機器。",
    access: {
      user: {
        name: { label: "API 金鑰", hint: "位於 Virtualizor 的 API Credentials > List API Pairs。" },
        secret: { label: "API 密碼" },
      },
    },
    settings: {
      planId: { label: "方案 ID", hint: "Virtualizor 中的方案。產品未設定的各項均取自該方案。" },
      osId: { label: "作業系統 ID", hint: "用於建立及重新安裝機器的作業系統範本。" },
      serverId: { label: "伺服器 ID", hint: "新機器所在的伺服器。主伺服器為 0。" },
      ips: { label: "IPv4 位址數" },
      cores: { label: "CPU 核心數", hint: "留空則使用方案中的值。" },
      memoryMegabytes: { label: "記憶體（MB）", hint: "留空則使用方案中的值。" },
    },
  }),
  ja: words({
    label: "Virtualizor",
    about: "Virtualizor で仮想マシンを作成します。",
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
      serverId: { label: "サーバー ID", hint: "マシンを作成するサーバーです。マスターは 0 です。" },
      ips: { label: "IPv4 アドレス数" },
      cores: { label: "CPU コア数", hint: "空欄の場合は、プランの値を使います。" },
      memoryMegabytes: { label: "メモリ（MB）", hint: "空欄の場合は、プランの値を使います。" },
    },
  }),
  de: words({
    label: "Virtualizor",
    about: "Richtet virtuelle Maschinen mit Virtualizor ein.",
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
      serverId: { label: "Server-ID", hint: "Der Server, auf dem Maschinen erstellt werden. Der Master hat die 0." },
      ips: { label: "IPv4-Adressen" },
      cores: { label: "CPU-Kerne", hint: "Lassen Sie das Feld leer, um den Wert des Plans zu übernehmen." },
      memoryMegabytes: {
        label: "Arbeitsspeicher (MB)",
        hint: "Lassen Sie das Feld leer, um den Wert des Plans zu übernehmen.",
      },
    },
  }),
  fr: words({
    label: "Virtualizor",
    about: "Crée des machines virtuelles avec Virtualizor.",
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
        hint: "Le serveur sur lequel les machines sont créées. Le serveur maître porte le numéro 0.",
      },
      ips: { label: "Adresses IPv4" },
      cores: { label: "Cœurs de processeur", hint: "Laissez ce champ vide pour reprendre la valeur du plan." },
      memoryMegabytes: { label: "Mémoire (Mo)", hint: "Laissez ce champ vide pour reprendre la valeur du plan." },
    },
  }),
  "pt-BR": words({
    label: "Virtualizor",
    about: "Cria máquinas virtuais com Virtualizor.",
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
        hint: "O servidor em que as máquinas são criadas. O servidor mestre é o 0.",
      },
      ips: { label: "Endereços IPv4" },
      cores: { label: "Núcleos de CPU", hint: "Deixe em branco para usar o valor do plano." },
      memoryMegabytes: { label: "Memória (MB)", hint: "Deixe em branco para usar o valor do plano." },
    },
  }),
});
