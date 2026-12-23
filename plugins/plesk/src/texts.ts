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
        hint: "Customers can create and manage customers of their own. The service plan is then a reseller plan, and the IP address stays empty.",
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
        hint: "客户可以创建并管理自己的客户。此时服务方案须为代理商方案，IP 地址留空。",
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
        hint: "客戶可以建立並管理自己的客戶。此時服務方案須為經銷商方案，IP 位址留空。",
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
        hint: "顧客が自分の顧客を作成し、管理できるようになります。この場合、サービスプランにはリセラープランを指定し、IP アドレスは空欄のままにします。",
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
        hint: "Das Konto kann eigene Kunden anlegen und verwalten. Der Serviceplan ist dann ein Reseller-Plan, und die IP-Adresse bleibt leer.",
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
        hint: "Les clients peuvent créer et gérer leurs propres clients. Le plan de service est alors un plan revendeur, et l’adresse IP reste vide.",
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
        hint: "Os clientes podem criar e administrar os próprios clientes. O plano de serviço passa a ser um plano de revenda, e o endereço IP fica em branco.",
      },
    },
  }),
});
