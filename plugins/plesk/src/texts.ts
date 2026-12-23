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
    about: "Sets up web hosting accounts on servers with Plesk.",
    access: {
      user: {
        name: { label: "User name", hint: "Leave it empty to use a secret key." },
        secret: { label: "Password" },
      },
      key: { label: "Secret key", hint: "Made on the server with “plesk bin secret_key --create”." },
    },
    settings: {
      plan: { label: "Service plan" },
      ip: { label: "IP address", hint: "Leave it empty to use the IP address of the server." },
      reseller: {
        label: "Reseller account",
        hint: "Customers can create and manage customers of their own. The service plan is then a reseller plan, and the IP address stays empty.",
      },
    },
  }),
  "zh-Hans": words({
    label: "Plesk",
    about: "在装有 Plesk 的服务器上开通虚拟主机账户。",
    access: {
      user: { name: { label: "用户名", hint: "留空则使用密钥登录。" }, secret: { label: "密码" } },
      key: { label: "密钥", hint: "在服务器上用“plesk bin secret_key --create”生成。" },
    },
    settings: {
      plan: { label: "服务方案" },
      ip: { label: "IP 地址", hint: "留空则使用服务器的 IP 地址。" },
      reseller: {
        label: "代理商账户",
        hint: "客户可以创建并管理自己的客户。此时服务方案须为代理商方案，IP 地址留空。",
      },
    },
  }),
  "zh-Hant": words({
    label: "Plesk",
    about: "在裝有 Plesk 的伺服器上開通虛擬主機帳戶。",
    access: {
      user: { name: { label: "使用者名稱", hint: "留空則使用金鑰登入。" }, secret: { label: "密碼" } },
      key: { label: "金鑰", hint: "在伺服器上用「plesk bin secret_key --create」產生。" },
    },
    settings: {
      plan: { label: "服務方案" },
      ip: { label: "IP 位址", hint: "留空則使用伺服器的 IP 位址。" },
      reseller: {
        label: "經銷商帳戶",
        hint: "客戶可以建立並管理自己的客戶。此時服務方案須為經銷商方案，IP 位址留空。",
      },
    },
  }),
  ja: words({
    label: "Plesk",
    about: "Plesk を備えたサーバーに、レンタルサーバーのアカウントを作成します。",
    access: {
      user: {
        name: { label: "ユーザー名", hint: "シークレットキーを使う場合は空欄にします。" },
        secret: { label: "パスワード" },
      },
      key: { label: "シークレットキー", hint: "サーバーで「plesk bin secret_key --create」を実行して作成します。" },
    },
    settings: {
      plan: { label: "サービスプラン" },
      ip: { label: "IP アドレス", hint: "空欄の場合は、サーバーの IP アドレスを使います。" },
      reseller: {
        label: "リセラーアカウント",
        hint: "顧客が自分の顧客を作成し、管理できるようになります。この場合、サービスプランにはリセラープランを指定し、IP アドレスは空欄のままにします。",
      },
    },
  }),
  de: words({
    label: "Plesk",
    about: "Richtet Webhosting-Konten auf Servern mit Plesk ein.",
    access: {
      user: {
        name: { label: "Benutzername", hint: "Leer lassen, um einen geheimen Schlüssel zu verwenden." },
        secret: { label: "Passwort" },
      },
      key: { label: "Geheimer Schlüssel", hint: "Auf dem Server erstellt mit „plesk bin secret_key --create“." },
    },
    settings: {
      plan: { label: "Serviceplan" },
      ip: { label: "IP-Adresse", hint: "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden." },
      reseller: {
        label: "Reseller-Konto",
        hint: "Das Konto kann eigene Kunden anlegen und verwalten. Der Serviceplan ist dann ein Reseller-Plan, und die IP-Adresse bleibt leer.",
      },
    },
  }),
  fr: words({
    label: "Plesk",
    about: "Crée des comptes d’hébergement web sur des serveurs équipés de Plesk.",
    access: {
      user: {
        name: { label: "Nom d’utilisateur", hint: "Laissez ce champ vide pour utiliser une clé secrète." },
        secret: { label: "Mot de passe" },
      },
      key: { label: "Clé secrète", hint: "Créée sur le serveur avec « plesk bin secret_key --create »." },
    },
    settings: {
      plan: { label: "Plan de service" },
      ip: { label: "Adresse IP", hint: "Laissez ce champ vide pour utiliser l’adresse IP du serveur." },
      reseller: {
        label: "Compte revendeur",
        hint: "Les clients peuvent créer et gérer leurs propres clients. Le plan de service est alors un plan revendeur, et l’adresse IP reste vide.",
      },
    },
  }),
  "pt-BR": words({
    label: "Plesk",
    about: "Cria contas de hospedagem de sites em servidores com Plesk.",
    access: {
      user: {
        name: { label: "Nome de usuário", hint: "Deixe em branco para usar uma chave secreta." },
        secret: { label: "Senha" },
      },
      key: { label: "Chave secreta", hint: "Criada no servidor com “plesk bin secret_key --create”." },
    },
    settings: {
      plan: { label: "Plano de serviço" },
      ip: { label: "Endereço IP", hint: "Deixe em branco para usar o endereço IP do servidor." },
      reseller: {
        label: "Conta de revenda",
        hint: "Os clientes podem criar e administrar os próprios clientes. O plano de serviço passa a ser um plano de revenda, e o endereço IP fica em branco.",
      },
    },
  }),
});
