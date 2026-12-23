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
    about: "Sets up web hosting accounts on servers with InterWorx.",
    access: {
      user: {
        name: { label: "E-mail address", hint: "Leave it empty to use an API key." },
        secret: { label: "Password" },
      },
      key: { label: "API key", hint: "Made in NodeWorx under NodeWorx › API Key, with its first and last line." },
    },
    settings: {
      package: {
        label: "Package",
        hint: "Name of a SiteWorx package in NodeWorx. Its limits are copied into the account.",
      },
      ip: { label: "IP address", hint: "Leave it empty to use the IP address of the server." },
    },
  }),
  "zh-Hans": words({
    label: "InterWorx",
    about: "在装有 InterWorx 的服务器上开通虚拟主机账户。",
    access: {
      user: { name: { label: "电子邮箱", hint: "留空则使用 API 密钥登录。" }, secret: { label: "密码" } },
      key: { label: "API 密钥", hint: "在 NodeWorx 的“NodeWorx › API Key”中生成，请连同第一行和最后一行一起填写。" },
    },
    settings: {
      package: { label: "套餐", hint: "NodeWorx 中 SiteWorx 套餐的名称。其限制会复制到账户中。" },
      ip: { label: "IP 地址", hint: "留空则使用服务器的 IP 地址。" },
    },
  }),
  "zh-Hant": words({
    label: "InterWorx",
    about: "在裝有 InterWorx 的伺服器上開通虛擬主機帳戶。",
    access: {
      user: { name: { label: "電子郵件地址", hint: "留空則使用 API 金鑰登入。" }, secret: { label: "密碼" } },
      key: { label: "API 金鑰", hint: "在 NodeWorx 的「NodeWorx › API Key」中產生，請連同第一行和最後一行一起填寫。" },
    },
    settings: {
      package: { label: "套裝方案", hint: "NodeWorx 中 SiteWorx 套裝方案的名稱。其限制會複製到帳戶中。" },
      ip: { label: "IP 位址", hint: "留空則使用伺服器的 IP 位址。" },
    },
  }),
  ja: words({
    label: "InterWorx",
    about: "InterWorx を備えたサーバーに、レンタルサーバーのアカウントを作成します。",
    access: {
      user: {
        name: { label: "メールアドレス", hint: "API キーを使う場合は空欄にします。" },
        secret: { label: "パスワード" },
      },
      key: {
        label: "API キー",
        hint: "NodeWorx の「NodeWorx › API Key」で作成します。最初の行と最後の行も含めて入力します。",
      },
    },
    settings: {
      package: {
        label: "パッケージ",
        hint: "NodeWorx にある SiteWorx パッケージの名前です。その制限がアカウントにコピーされます。",
      },
      ip: { label: "IP アドレス", hint: "空欄の場合は、サーバーの IP アドレスを使います。" },
    },
  }),
  de: words({
    label: "InterWorx",
    about: "Richtet Webhosting-Konten auf Servern mit InterWorx ein.",
    access: {
      user: {
        name: { label: "E-Mail-Adresse", hint: "Leer lassen, um einen API-Schlüssel zu verwenden." },
        secret: { label: "Passwort" },
      },
      key: {
        label: "API-Schlüssel",
        hint: "In NodeWorx unter NodeWorx › API Key erstellt, mit der ersten und der letzten Zeile.",
      },
    },
    settings: {
      package: {
        label: "Paket",
        hint: "Name eines SiteWorx-Pakets in NodeWorx. Seine Limits werden in das Konto übernommen.",
      },
      ip: { label: "IP-Adresse", hint: "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden." },
    },
  }),
  fr: words({
    label: "InterWorx",
    about: "Crée des comptes d’hébergement web sur des serveurs équipés de InterWorx.",
    access: {
      user: {
        name: { label: "Adresse e-mail", hint: "Laissez ce champ vide pour utiliser une clé API." },
        secret: { label: "Mot de passe" },
      },
      key: {
        label: "Clé d’API",
        hint: "Créée dans NodeWorx sous NodeWorx › API Key, avec sa première et sa dernière ligne.",
      },
    },
    settings: {
      package: {
        label: "Forfait",
        hint: "Nom d’un forfait SiteWorx dans NodeWorx. Ses limites sont copiées dans le compte.",
      },
      ip: { label: "Adresse IP", hint: "Laissez ce champ vide pour utiliser l’adresse IP du serveur." },
    },
  }),
  "pt-BR": words({
    label: "InterWorx",
    about: "Cria contas de hospedagem de sites em servidores com InterWorx.",
    access: {
      user: {
        name: { label: "Endereço de e-mail", hint: "Deixe em branco para usar uma chave de API." },
        secret: { label: "Senha" },
      },
      key: {
        label: "Chave de API",
        hint: "Criada no NodeWorx em NodeWorx › API Key, com a primeira e a última linha.",
      },
    },
    settings: {
      package: {
        label: "Pacote",
        hint: "Nome de um pacote do SiteWorx no NodeWorx. Os limites dele são copiados para a conta.",
      },
      ip: { label: "Endereço IP", hint: "Deixe em branco para usar o endereço IP do servidor." },
    },
  }),
});
