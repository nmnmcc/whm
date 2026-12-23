/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  registrars: { namecheap: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Namecheap",
    about: "API key, allowed IP address",
    settings: {
      apiUser: { label: "API user" },
      account: {
        label: "Account",
        hint: "Empty: account of the API user",
      },
      clientIp: {
        label: "IP address of this server",
        hint: "Public IPv4 address",
      },
      sandbox: { label: "Test environment", hint: "sandbox.namecheap.com" },
      apiKey: { label: "API key", hint: "Profile › Tools › API Access" },
    },
  }),
  "zh-Hans": words({
    label: "Namecheap",
    about: "API 密钥、允许的 IP 地址",
    settings: {
      apiUser: { label: "API 用户" },
      account: { label: "账户", hint: "留空：API 用户的账户" },
      clientIp: {
        label: "本服务器的 IP 地址",
        hint: "公网 IPv4 地址",
      },
      sandbox: { label: "测试环境" },
      apiKey: { label: "API 密钥" },
    },
  }),
  "zh-Hant": words({
    label: "Namecheap",
    about: "API 金鑰、允許的 IP 位址",
    settings: {
      apiUser: { label: "API 使用者" },
      account: { label: "帳戶", hint: "留空：API 使用者的帳戶" },
      clientIp: {
        label: "此伺服器的 IP 位址",
        hint: "公用 IPv4 位址",
      },
      sandbox: { label: "測試環境" },
      apiKey: { label: "API 金鑰" },
    },
  }),
  ja: words({
    label: "Namecheap",
    about: "API キー、許可された IP アドレス",
    settings: {
      apiUser: { label: "API ユーザー" },
      account: {
        label: "アカウント",
        hint: "空欄：API ユーザーのアカウント",
      },
      clientIp: {
        label: "このサーバーの IP アドレス",
        hint: "グローバル IPv4 アドレス",
      },
      sandbox: { label: "テスト環境" },
      apiKey: { label: "API キー" },
    },
  }),
  de: words({
    label: "Namecheap",
    about: "API-Schlüssel, freigegebene IP-Adresse",
    settings: {
      apiUser: { label: "API-Benutzername" },
      account: {
        label: "Konto",
        hint: "Leer: Konto des API-Benutzers",
      },
      clientIp: {
        label: "IP-Adresse dieses Servers",
        hint: "Öffentliche IPv4-Adresse",
      },
      sandbox: { label: "Testumgebung" },
      apiKey: { label: "API-Schlüssel" },
    },
  }),
  fr: words({
    label: "Namecheap",
    about: "Clé API, adresse IP autorisée",
    settings: {
      apiUser: { label: "Utilisateur de l’API" },
      account: {
        label: "Compte",
        hint: "Vide : compte de l’utilisateur de l’API",
      },
      clientIp: {
        label: "Adresse IP de ce serveur",
        hint: "Adresse IPv4 publique",
      },
      sandbox: {
        label: "Environnement de test",
      },
      apiKey: { label: "Clé API" },
    },
  }),
  "pt-BR": words({
    label: "Namecheap",
    about: "Chave de API, endereço IP liberado",
    settings: {
      apiUser: { label: "Usuário da API" },
      account: {
        label: "Conta",
        hint: "Vazio: conta do usuário da API",
      },
      clientIp: {
        label: "Endereço IP deste servidor",
        hint: "Endereço IPv4 público",
      },
      sandbox: { label: "Ambiente de testes" },
      apiKey: { label: "Chave de API" },
    },
  }),
});
