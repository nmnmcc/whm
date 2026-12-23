/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { cpanel: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "cPanel & WHM",
    about: "Web hosting accounts",
    access: { user: { name: { label: "User name" }, secret: { label: "API token" } } },
    settings: {
      package: {
        label: "Package",
        hint: "Such as reseller_basic",
      },
      dedicatedIp: { label: "Dedicated IP address" },
      reseller: { label: "Reseller account" },
      resellerAccounts: { label: "Accounts of the reseller" },
      resellerDiskGigabytes: { label: "Disk of the reseller in GB" },
      resellerTrafficGigabytes: { label: "Traffic of the reseller in GB" },
      oversell: {
        label: "Overselling",
        hint: "Only with limits of disk and traffic",
      },
      keepDns: {
        label: "Keep the DNS zone",
        hint: "After the account is deleted",
      },
    },
  }),
  "zh-Hans": words({
    label: "cPanel & WHM",
    about: "虚拟主机账户",
    access: { user: { name: { label: "用户名" }, secret: { label: "API 令牌" } } },
    settings: {
      package: { label: "套餐", hint: "例如 reseller_basic" },
      dedicatedIp: { label: "独立 IP 地址" },
      reseller: { label: "代理商账户" },
      resellerAccounts: { label: "代理商的账户数" },
      resellerDiskGigabytes: { label: "代理商的磁盘空间（GB）" },
      resellerTrafficGigabytes: { label: "代理商的流量（GB）" },
      oversell: {
        label: "超售",
        hint: "须设置磁盘和流量上限",
      },
      keepDns: { label: "保留 DNS 区域", hint: "账户删除后" },
    },
  }),
  "zh-Hant": words({
    label: "cPanel & WHM",
    about: "虛擬主機帳戶",
    access: { user: { name: { label: "使用者名稱" }, secret: { label: "API 權杖" } } },
    settings: {
      package: { label: "套裝方案", hint: "例如 reseller_basic" },
      dedicatedIp: { label: "獨立 IP 位址" },
      reseller: { label: "經銷商帳戶" },
      resellerAccounts: { label: "經銷商的帳戶數" },
      resellerDiskGigabytes: { label: "經銷商的磁碟空間（GB）" },
      resellerTrafficGigabytes: { label: "經銷商的流量（GB）" },
      oversell: {
        label: "超賣",
        hint: "須設定磁碟和流量上限",
      },
      keepDns: { label: "保留 DNS 區域", hint: "帳戶刪除後" },
    },
  }),
  ja: words({
    label: "cPanel & WHM",
    about: "レンタルサーバーのアカウント",
    access: { user: { name: { label: "ユーザー名" }, secret: { label: "API トークン" } } },
    settings: {
      package: {
        label: "パッケージ",
        hint: "例：reseller_basic",
      },
      dedicatedIp: {
        label: "専用 IP アドレス",
      },
      reseller: { label: "リセラーアカウント" },
      resellerAccounts: { label: "リセラーのアカウント数" },
      resellerDiskGigabytes: { label: "リセラーのディスク容量（GB）" },
      resellerTrafficGigabytes: { label: "リセラーの転送量（GB）" },
      oversell: {
        label: "オーバーセル",
        hint: "ディスクと転送量の上限が必要",
      },
      keepDns: {
        label: "DNS ゾーンを残す",
        hint: "アカウント削除後",
      },
    },
  }),
  de: words({
    label: "cPanel & WHM",
    about: "Webhosting-Konten",
    access: { user: { name: { label: "Benutzername" }, secret: { label: "API-Token" } } },
    settings: {
      package: {
        label: "Paket",
        hint: "Zum Beispiel reseller_basic",
      },
      dedicatedIp: { label: "Eigene IP-Adresse" },
      reseller: { label: "Reseller-Konto" },
      resellerAccounts: { label: "Konten des Resellers" },
      resellerDiskGigabytes: { label: "Speicherplatz des Resellers in GB" },
      resellerTrafficGigabytes: { label: "Datenverkehr des Resellers in GB" },
      oversell: {
        label: "Überverkauf",
        hint: "Nur mit Grenzen für Speicher und Traffic",
      },
      keepDns: {
        label: "DNS-Zone behalten",
        hint: "Nach dem Löschen des Kontos",
      },
    },
  }),
  fr: words({
    label: "cPanel & WHM",
    about: "Comptes d’hébergement web",
    access: { user: { name: { label: "Nom d’utilisateur" }, secret: { label: "Jeton d’API" } } },
    settings: {
      package: {
        label: "Forfait",
        hint: "Par exemple reseller_basic",
      },
      dedicatedIp: { label: "Adresse IP dédiée" },
      reseller: { label: "Compte revendeur" },
      resellerAccounts: { label: "Comptes du revendeur" },
      resellerDiskGigabytes: { label: "Espace disque du revendeur en Go" },
      resellerTrafficGigabytes: { label: "Trafic du revendeur en Go" },
      oversell: {
        label: "Survente",
        hint: "Seulement avec des limites d’espace et de trafic",
      },
      keepDns: {
        label: "Conserver la zone DNS",
        hint: "Après la suppression du compte",
      },
    },
  }),
  "pt-BR": words({
    label: "cPanel & WHM",
    about: "Contas de hospedagem de sites",
    access: { user: { name: { label: "Nome de usuário" }, secret: { label: "Token de API" } } },
    settings: {
      package: {
        label: "Pacote",
        hint: "Por exemplo reseller_basic",
      },
      dedicatedIp: { label: "Endereço IP dedicado" },
      reseller: { label: "Conta de revenda" },
      resellerAccounts: { label: "Contas da revenda" },
      resellerDiskGigabytes: { label: "Disco da revenda em GB" },
      resellerTrafficGigabytes: { label: "Tráfego da revenda em GB" },
      oversell: {
        label: "Venda acima da capacidade",
        hint: "Só com limites de disco e tráfego",
      },
      keepDns: {
        label: "Manter a zona DNS",
        hint: "Após a exclusão da conta",
      },
    },
  }),
});
