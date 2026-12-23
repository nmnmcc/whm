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
    about: "Sets up web hosting accounts on servers with cPanel & WHM.",
    access: { user: { name: { label: "User name" }, secret: { label: "API token" } } },
    settings: {
      package: {
        label: "Package",
        hint: "Name of the package in WHM, including the prefix of the reseller if there is one, such as reseller_basic.",
      },
      dedicatedIp: { label: "Dedicated IP address", hint: "Every account gets a free IP address of the server." },
      reseller: { label: "Reseller account", hint: "Customers can create and manage accounts of their own." },
      resellerAccounts: { label: "Accounts of the reseller" },
      resellerDiskGigabytes: { label: "Disk of the reseller in GB" },
      resellerTrafficGigabytes: { label: "Traffic of the reseller in GB" },
      oversell: {
        label: "Overselling",
        hint: "The reseller may give its customers more disk and traffic than it has. Only with limits of both.",
      },
      keepDns: {
        label: "Keep the DNS zone",
        hint: "When the account is deleted, its domain stays in the DNS of the server, for instance for mail elsewhere.",
      },
    },
  }),
  "zh-Hans": words({
    label: "cPanel & WHM",
    about: "在装有 cPanel & WHM 的服务器上开通虚拟主机账户。",
    access: { user: { name: { label: "用户名" }, secret: { label: "API 令牌" } } },
    settings: {
      package: { label: "套餐", hint: "WHM 中的套餐名称，如有代理商前缀也请写上，例如 reseller_basic。" },
      dedicatedIp: { label: "独立 IP 地址", hint: "为每个账户分配服务器的一个空闲 IP 地址。" },
      reseller: { label: "代理商账户", hint: "客户可以创建并管理自己的账户。" },
      resellerAccounts: { label: "代理商的账户数" },
      resellerDiskGigabytes: { label: "代理商的磁盘空间（GB）" },
      resellerTrafficGigabytes: { label: "代理商的流量（GB）" },
      oversell: {
        label: "超售",
        hint: "代理商可以为其客户分配超出自身额度的磁盘空间和流量。仅在两者都设有上限时有效。",
      },
      keepDns: { label: "保留 DNS 区域", hint: "删除账户时，其域名仍保留在服务器的 DNS 中，例如邮件托管在别处时。" },
    },
  }),
  "zh-Hant": words({
    label: "cPanel & WHM",
    about: "在裝有 cPanel & WHM 的伺服器上開通虛擬主機帳戶。",
    access: { user: { name: { label: "使用者名稱" }, secret: { label: "API 權杖" } } },
    settings: {
      package: { label: "套裝方案", hint: "WHM 中的套裝方案名稱，如有經銷商字首也請寫上，例如 reseller_basic。" },
      dedicatedIp: { label: "獨立 IP 位址", hint: "為每個帳戶分配伺服器的一個閒置 IP 位址。" },
      reseller: { label: "經銷商帳戶", hint: "客戶可以建立並管理自己的帳戶。" },
      resellerAccounts: { label: "經銷商的帳戶數" },
      resellerDiskGigabytes: { label: "經銷商的磁碟空間（GB）" },
      resellerTrafficGigabytes: { label: "經銷商的流量（GB）" },
      oversell: {
        label: "超賣",
        hint: "經銷商可以為其客戶分配超出自身額度的磁碟空間和流量。僅在兩者皆設有上限時有效。",
      },
      keepDns: { label: "保留 DNS 區域", hint: "刪除帳戶時，其網域仍保留在伺服器的 DNS 中，例如郵件託管在別處時。" },
    },
  }),
  ja: words({
    label: "cPanel & WHM",
    about: "cPanel & WHM を備えたサーバーに、レンタルサーバーのアカウントを作成します。",
    access: { user: { name: { label: "ユーザー名" }, secret: { label: "API トークン" } } },
    settings: {
      package: {
        label: "パッケージ",
        hint: "WHM でのパッケージ名です。リセラーの接頭辞がある場合は、それも含めます（例：reseller_basic）。",
      },
      dedicatedIp: {
        label: "専用 IP アドレス",
        hint: "アカウントごとに、サーバーの空いている IP アドレスを割り当てます。",
      },
      reseller: { label: "リセラーアカウント", hint: "顧客が自分でアカウントを作成し、管理できるようになります。" },
      resellerAccounts: { label: "リセラーのアカウント数" },
      resellerDiskGigabytes: { label: "リセラーのディスク容量（GB）" },
      resellerTrafficGigabytes: { label: "リセラーの転送量（GB）" },
      oversell: {
        label: "オーバーセル",
        hint: "リセラーは、自身の割り当てを超えるディスク容量と転送量をお客様に提供できます。両方に上限がある場合のみ有効です。",
      },
      keepDns: {
        label: "DNS ゾーンを残す",
        hint: "アカウントを削除しても、そのドメインはサーバーの DNS に残ります。メールを別の場所で運用する場合などに使います。",
      },
    },
  }),
  de: words({
    label: "cPanel & WHM",
    about: "Richtet Webhosting-Konten auf Servern mit cPanel & WHM ein.",
    access: { user: { name: { label: "Benutzername" }, secret: { label: "API-Token" } } },
    settings: {
      package: {
        label: "Paket",
        hint: "Name des Pakets in WHM, gegebenenfalls mit dem Präfix des Reseller-Kontos, zum Beispiel reseller_basic.",
      },
      dedicatedIp: { label: "Eigene IP-Adresse", hint: "Jedes Konto erhält eine freie IP-Adresse des Servers." },
      reseller: { label: "Reseller-Konto", hint: "Das Konto kann eigene Konten anlegen und verwalten." },
      resellerAccounts: { label: "Konten des Resellers" },
      resellerDiskGigabytes: { label: "Speicherplatz des Resellers in GB" },
      resellerTrafficGigabytes: { label: "Datenverkehr des Resellers in GB" },
      oversell: {
        label: "Überverkauf",
        hint: "Der Reseller darf seinen Kunden mehr Speicherplatz und Datenverkehr geben, als er selbst hat. Nur mit Grenzen für beides.",
      },
      keepDns: {
        label: "DNS-Zone behalten",
        hint: "Wenn das Konto gelöscht wird, bleibt seine Domain im DNS des Servers, etwa für E-Mail anderswo.",
      },
    },
  }),
  fr: words({
    label: "cPanel & WHM",
    about: "Crée des comptes d’hébergement web sur des serveurs équipés de cPanel & WHM.",
    access: { user: { name: { label: "Nom d’utilisateur" }, secret: { label: "Jeton d’API" } } },
    settings: {
      package: {
        label: "Forfait",
        hint: "Nom du forfait dans WHM, avec le préfixe du revendeur s’il y en a un, par exemple reseller_basic.",
      },
      dedicatedIp: { label: "Adresse IP dédiée", hint: "Chaque compte reçoit une adresse IP libre du serveur." },
      reseller: { label: "Compte revendeur", hint: "Les clients peuvent créer et gérer leurs propres comptes." },
      resellerAccounts: { label: "Comptes du revendeur" },
      resellerDiskGigabytes: { label: "Espace disque du revendeur en Go" },
      resellerTrafficGigabytes: { label: "Trafic du revendeur en Go" },
      oversell: {
        label: "Survente",
        hint: "Le revendeur peut attribuer à ses clients plus d’espace disque et de trafic qu’il n’en dispose. Uniquement avec des limites pour les deux.",
      },
      keepDns: {
        label: "Conserver la zone DNS",
        hint: "À la suppression du compte, son domaine reste dans le DNS du serveur, par exemple pour des e-mails hébergés ailleurs.",
      },
    },
  }),
  "pt-BR": words({
    label: "cPanel & WHM",
    about: "Cria contas de hospedagem de sites em servidores com cPanel & WHM.",
    access: { user: { name: { label: "Nome de usuário" }, secret: { label: "Token de API" } } },
    settings: {
      package: {
        label: "Pacote",
        hint: "Nome do pacote no WHM, com o prefixo da revenda, se houver, por exemplo reseller_basic.",
      },
      dedicatedIp: { label: "Endereço IP dedicado", hint: "Cada conta recebe um endereço IP livre do servidor." },
      reseller: { label: "Conta de revenda", hint: "Os clientes podem criar e administrar as próprias contas." },
      resellerAccounts: { label: "Contas da revenda" },
      resellerDiskGigabytes: { label: "Disco da revenda em GB" },
      resellerTrafficGigabytes: { label: "Tráfego da revenda em GB" },
      oversell: {
        label: "Venda acima da capacidade",
        hint: "A revenda pode dar aos clientes mais disco e tráfego do que tem. Só com limites para ambos.",
      },
      keepDns: {
        label: "Manter a zona DNS",
        hint: "Quando a conta é excluída, o domínio continua no DNS do servidor, por exemplo para e-mails hospedados em outro lugar.",
      },
    },
  }),
});
