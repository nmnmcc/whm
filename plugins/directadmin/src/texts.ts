/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { directadmin: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "DirectAdmin",
    about: "Web hosting accounts",
    access: {
      user: {
        name: { label: "User name" },
        secret: { label: "Password", hint: "Or a login key" },
      },
    },
    settings: {
      package: { label: "Package" },
      ip: { label: "IP address", hint: "Empty: IP address of the server" },
      reseller: {
        label: "Reseller account",
        hint: "Requires a reseller package",
      },
    },
  }),
  "zh-Hans": words({
    label: "DirectAdmin",
    about: "虚拟主机账户",
    access: {
      user: { name: { label: "用户名" }, secret: { label: "密码", hint: "或登录密钥" } },
    },
    settings: {
      package: { label: "套餐" },
      ip: { label: "IP 地址", hint: "留空：服务器的 IP 地址" },
      reseller: { label: "代理商账户", hint: "需要经销商套餐" },
    },
  }),
  "zh-Hant": words({
    label: "DirectAdmin",
    about: "虛擬主機帳戶",
    access: {
      user: { name: { label: "使用者名稱" }, secret: { label: "密碼", hint: "或登入金鑰" } },
    },
    settings: {
      package: { label: "套裝方案" },
      ip: { label: "IP 位址", hint: "留空：伺服器的 IP 位址" },
      reseller: {
        label: "經銷商帳戶",
        hint: "需要經銷商方案",
      },
    },
  }),
  ja: words({
    label: "DirectAdmin",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: { label: "ユーザー名" },
        secret: { label: "パスワード", hint: "またはログインキー" },
      },
    },
    settings: {
      package: { label: "パッケージ" },
      ip: { label: "IP アドレス", hint: "空欄：サーバーの IP アドレス" },
      reseller: {
        label: "リセラーアカウント",
        hint: "リセラーパッケージが必要",
      },
    },
  }),
  de: words({
    label: "DirectAdmin",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: { label: "Benutzername" },
        secret: { label: "Passwort", hint: "Oder ein Login Key" },
      },
    },
    settings: {
      package: { label: "Paket" },
      ip: { label: "IP-Adresse", hint: "Leer: IP-Adresse des Servers" },
      reseller: {
        label: "Reseller-Konto",
        hint: "Setzt ein Reseller-Paket voraus",
      },
    },
  }),
  fr: words({
    label: "DirectAdmin",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: { label: "Nom d’utilisateur" },
        secret: {
          label: "Mot de passe",
          hint: "Ou une login key",
        },
      },
    },
    settings: {
      package: { label: "Forfait" },
      ip: { label: "Adresse IP", hint: "Vide : adresse IP du serveur" },
      reseller: {
        label: "Compte revendeur",
        hint: "Nécessite un forfait revendeur",
      },
    },
  }),
  "pt-BR": words({
    label: "DirectAdmin",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: { label: "Nome de usuário" },
        secret: { label: "Senha", hint: "Ou uma login key" },
      },
    },
    settings: {
      package: { label: "Pacote" },
      ip: { label: "Endereço IP", hint: "Vazio: endereço IP do servidor" },
      reseller: {
        label: "Conta de revenda",
        hint: "Requer um pacote de revenda",
      },
    },
  }),
});
