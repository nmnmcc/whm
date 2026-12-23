/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { interworx: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "InterWorx",
    about: "Web hosting accounts",
    access: {
      user: {
        name: { label: "E-mail address", hint: "Empty: API key" },
        secret: { label: "Password" },
      },
      key: { label: "API key", hint: "With first and last line" },
    },
    settings: {
      package: {
        label: "Package",
        hint: "Name of a SiteWorx package in NodeWorx. Its limits are copied into the account.",
      },
      ip: { label: "IP address", hint: "Empty: IP address of the server" },
    },
  }),
  "zh-Hans": words({
    label: "InterWorx",
    about: "虚拟主机账户",
    access: {
      user: { name: { label: "电子邮箱", hint: "留空：API 密钥" }, secret: { label: "密码" } },
      key: { label: "API 密钥", hint: "含首行和末行" },
    },
    settings: {
      package: { label: "套餐", hint: "NodeWorx 中 SiteWorx 套餐的名称。其限制会复制到账户中。" },
      ip: { label: "IP 地址", hint: "留空：服务器的 IP 地址" },
    },
  }),
  "zh-Hant": words({
    label: "InterWorx",
    about: "虛擬主機帳戶",
    access: {
      user: { name: { label: "電子郵件地址", hint: "留空：API 金鑰" }, secret: { label: "密碼" } },
      key: { label: "API 金鑰", hint: "含首行和末行" },
    },
    settings: {
      package: { label: "套裝方案", hint: "NodeWorx 中 SiteWorx 套裝方案的名稱。其限制會複製到帳戶中。" },
      ip: { label: "IP 位址", hint: "留空：伺服器的 IP 位址" },
    },
  }),
  ja: words({
    label: "InterWorx",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: { label: "メールアドレス", hint: "空欄：API キー" },
        secret: { label: "パスワード" },
      },
      key: {
        label: "API キー",
        hint: "最初と最後の行も含める",
      },
    },
    settings: {
      package: {
        label: "パッケージ",
        hint: "NodeWorx にある SiteWorx パッケージの名前です。その制限がアカウントにコピーされます。",
      },
      ip: { label: "IP アドレス", hint: "空欄：サーバーの IP アドレス" },
    },
  }),
  de: words({
    label: "InterWorx",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: { label: "E-Mail-Adresse", hint: "Leer: API-Schlüssel" },
        secret: { label: "Passwort" },
      },
      key: {
        label: "API-Schlüssel",
        hint: "Mit erster und letzter Zeile",
      },
    },
    settings: {
      package: {
        label: "Paket",
        hint: "Name eines SiteWorx-Pakets in NodeWorx. Seine Limits werden in das Konto übernommen.",
      },
      ip: { label: "IP-Adresse", hint: "Leer: IP-Adresse des Servers" },
    },
  }),
  fr: words({
    label: "InterWorx",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: { label: "Adresse e-mail", hint: "Vide : clé API" },
        secret: { label: "Mot de passe" },
      },
      key: {
        label: "Clé d’API",
        hint: "Avec la première et la dernière ligne",
      },
    },
    settings: {
      package: {
        label: "Forfait",
        hint: "Nom d’un forfait SiteWorx dans NodeWorx. Ses limites sont copiées dans le compte.",
      },
      ip: { label: "Adresse IP", hint: "Vide : adresse IP du serveur" },
    },
  }),
  "pt-BR": words({
    label: "InterWorx",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: { label: "Endereço de e-mail", hint: "Vazio: chave de API" },
        secret: { label: "Senha" },
      },
      key: {
        label: "Chave de API",
        hint: "Com a primeira e a última linha",
      },
    },
    settings: {
      package: {
        label: "Pacote",
        hint: "Nome de um pacote do SiteWorx no NodeWorx. Os limites dele são copiados para a conta.",
      },
      ip: { label: "Endereço IP", hint: "Vazio: endereço IP do servidor" },
    },
  }),
});
