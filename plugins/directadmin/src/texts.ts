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
        secret: { label: "Password", hint: "Better a login key than the password of the account." },
      },
    },
    settings: {
      package: { label: "Package" },
      ip: { label: "IP address", hint: "Empty: IP address of the server" },
      reseller: {
        label: "Reseller account",
        hint: "Customers can create and manage accounts of their own. The package is then a reseller package, and the IP address stays empty.",
      },
    },
  }),
  "zh-Hans": words({
    label: "DirectAdmin",
    about: "虚拟主机账户",
    access: {
      user: { name: { label: "用户名" }, secret: { label: "密码", hint: "建议使用登录密钥，而不是账户密码。" } },
    },
    settings: {
      package: { label: "套餐" },
      ip: { label: "IP 地址", hint: "留空：服务器的 IP 地址" },
      reseller: { label: "代理商账户", hint: "客户可以创建并管理自己的账户。此时套餐须为代理商套餐，IP 地址留空。" },
    },
  }),
  "zh-Hant": words({
    label: "DirectAdmin",
    about: "虛擬主機帳戶",
    access: {
      user: { name: { label: "使用者名稱" }, secret: { label: "密碼", hint: "建議使用登入金鑰，而不是帳戶密碼。" } },
    },
    settings: {
      package: { label: "套裝方案" },
      ip: { label: "IP 位址", hint: "留空：伺服器的 IP 位址" },
      reseller: {
        label: "經銷商帳戶",
        hint: "客戶可以建立並管理自己的帳戶。此時套裝方案須為經銷商套裝方案，IP 位址留空。",
      },
    },
  }),
  ja: words({
    label: "DirectAdmin",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: { label: "ユーザー名" },
        secret: { label: "パスワード", hint: "アカウントのパスワードよりも、ログインキーをおすすめします。" },
      },
    },
    settings: {
      package: { label: "パッケージ" },
      ip: { label: "IP アドレス", hint: "空欄：サーバーの IP アドレス" },
      reseller: {
        label: "リセラーアカウント",
        hint: "顧客が自分でアカウントを作成し、管理できるようになります。この場合、パッケージにはリセラーパッケージを指定し、IP アドレスは空欄のままにします。",
      },
    },
  }),
  de: words({
    label: "DirectAdmin",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: { label: "Benutzername" },
        secret: { label: "Passwort", hint: "Besser ein Login-Schlüssel als das Passwort des Kontos." },
      },
    },
    settings: {
      package: { label: "Paket" },
      ip: { label: "IP-Adresse", hint: "Leer: IP-Adresse des Servers" },
      reseller: {
        label: "Reseller-Konto",
        hint: "Das Konto kann eigene Konten anlegen und verwalten. Das Paket ist dann ein Reseller-Paket, und die IP-Adresse bleibt leer.",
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
          hint: "De préférence une clé de connexion plutôt que le mot de passe du compte.",
        },
      },
    },
    settings: {
      package: { label: "Forfait" },
      ip: { label: "Adresse IP", hint: "Vide : adresse IP du serveur" },
      reseller: {
        label: "Compte revendeur",
        hint: "Les clients peuvent créer et gérer leurs propres comptes. Le forfait est alors un forfait revendeur, et l’adresse IP reste vide.",
      },
    },
  }),
  "pt-BR": words({
    label: "DirectAdmin",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: { label: "Nome de usuário" },
        secret: { label: "Senha", hint: "De preferência uma chave de login em vez da senha da conta." },
      },
    },
    settings: {
      package: { label: "Pacote" },
      ip: { label: "Endereço IP", hint: "Vazio: endereço IP do servidor" },
      reseller: {
        label: "Conta de revenda",
        hint: "Os clientes podem criar e administrar as próprias contas. O pacote passa a ser um pacote de revenda, e o endereço IP fica em branco.",
      },
    },
  }),
});
