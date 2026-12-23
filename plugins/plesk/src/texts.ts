/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { plesk: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Plesk",
    about: "Web hosting accounts",
    access: {
      user: {
        name: { label: "User name", hint: "Empty: secret key" },
        secret: { label: "Password" },
      },
      key: { label: "Secret key", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "Service plan" },
      ip: { label: "IP address", hint: "Empty: IP address of the server" },
      reseller: {
        label: "Reseller account",
        hint: "Requires a reseller plan",
      },
    },
  }),
  "zh-Hans": words({
    label: "Plesk",
    about: "虚拟主机账户",
    access: {
      user: { name: { label: "用户名", hint: "留空：密钥" }, secret: { label: "密码" } },
      key: { label: "密钥", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "服务方案" },
      ip: { label: "IP 地址", hint: "留空：服务器的 IP 地址" },
      reseller: {
        label: "代理商账户",
        hint: "需要经销商方案",
      },
    },
  }),
  "zh-Hant": words({
    label: "Plesk",
    about: "虛擬主機帳戶",
    access: {
      user: { name: { label: "使用者名稱", hint: "留空：金鑰" }, secret: { label: "密碼" } },
      key: { label: "金鑰", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "服務方案" },
      ip: { label: "IP 位址", hint: "留空：伺服器的 IP 位址" },
      reseller: {
        label: "經銷商帳戶",
        hint: "需要經銷商方案",
      },
    },
  }),
  ja: words({
    label: "Plesk",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: { label: "ユーザー名", hint: "空欄：シークレットキー" },
        secret: { label: "パスワード" },
      },
      key: { label: "シークレットキー", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "サービスプラン" },
      ip: { label: "IP アドレス", hint: "空欄：サーバーの IP アドレス" },
      reseller: {
        label: "リセラーアカウント",
        hint: "リセラープランが必要",
      },
    },
  }),
  de: words({
    label: "Plesk",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: { label: "Benutzername", hint: "Leer: geheimer Schlüssel" },
        secret: { label: "Passwort" },
      },
      key: { label: "Geheimer Schlüssel", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "Serviceplan" },
      ip: { label: "IP-Adresse", hint: "Leer: IP-Adresse des Servers" },
      reseller: {
        label: "Reseller-Konto",
        hint: "Setzt einen Reseller-Plan voraus",
      },
    },
  }),
  fr: words({
    label: "Plesk",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: { label: "Nom d’utilisateur", hint: "Vide : clé secrète" },
        secret: { label: "Mot de passe" },
      },
      key: { label: "Clé secrète", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "Plan de service" },
      ip: { label: "Adresse IP", hint: "Vide : adresse IP du serveur" },
      reseller: {
        label: "Compte revendeur",
        hint: "Nécessite un plan revendeur",
      },
    },
  }),
  "pt-BR": words({
    label: "Plesk",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: { label: "Nome de usuário", hint: "Vazio: chave secreta" },
        secret: { label: "Senha" },
      },
      key: { label: "Chave secreta", hint: "plesk bin secret_key --create" },
    },
    settings: {
      plan: { label: "Plano de serviço" },
      ip: { label: "Endereço IP", hint: "Vazio: endereço IP do servidor" },
      reseller: {
        label: "Conta de revenda",
        hint: "Requer um plano de revenda",
      },
    },
  }),
});
