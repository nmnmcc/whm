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
    about: "You need an API key there, and have to let this server in.",
    settings: {
      apiUser: { label: "API user" },
      account: {
        label: "Account",
        hint: "The account in which domains are registered. Leave it empty if it is that of the API user.",
      },
      clientIp: {
        label: "IP address of this server",
        hint: "Public IPv4 address of this server. Add it to the whitelist under API Access as well.",
      },
      sandbox: { label: "Test environment", hint: "Uses sandbox.namecheap.com, which requires a separate account." },
      apiKey: { label: "API key", hint: "In your Namecheap account under Profile > Tools > API Access." },
    },
  }),
  "zh-Hans": words({
    label: "Namecheap",
    about: "您需要那里的 API 密钥，并允许此服务器访问。",
    settings: {
      apiUser: { label: "API 用户" },
      account: { label: "账户", hint: "用于注册域名的账户。如果与 API 用户的账户相同，请留空。" },
      clientIp: {
        label: "本服务器的 IP 地址",
        hint: "本服务器的公网 IPv4 地址。请同时将其加入 API Access 中的白名单。",
      },
      sandbox: { label: "测试环境", hint: "使用 sandbox.namecheap.com，需要单独的账户。" },
      apiKey: { label: "API 密钥", hint: "位于 Namecheap 账户的 Profile > Tools > API Access。" },
    },
  }),
  "zh-Hant": words({
    label: "Namecheap",
    about: "您需要那裡的 API 金鑰，並允許此伺服器存取。",
    settings: {
      apiUser: { label: "API 使用者" },
      account: { label: "帳戶", hint: "用於註冊網域的帳戶。如與 API 使用者的帳戶相同，請留空。" },
      clientIp: {
        label: "此伺服器的 IP 位址",
        hint: "此伺服器的公開 IPv4 位址。請同時將其加入 API Access 中的白名單。",
      },
      sandbox: { label: "測試環境", hint: "使用 sandbox.namecheap.com，需要另一個帳戶。" },
      apiKey: { label: "API 金鑰", hint: "位於 Namecheap 帳戶的 Profile > Tools > API Access。" },
    },
  }),
  ja: words({
    label: "Namecheap",
    about: "API キーと、このサーバーの接続許可が必要です。",
    settings: {
      apiUser: { label: "API ユーザー" },
      account: {
        label: "アカウント",
        hint: "ドメインを登録するアカウントです。API ユーザーのものと同じ場合は空欄にしてください。",
      },
      clientIp: {
        label: "このサーバーの IP アドレス",
        hint: "このサーバーのグローバル IPv4 アドレスです。API Access のホワイトリストにも登録してください。",
      },
      sandbox: { label: "テスト環境", hint: "sandbox.namecheap.com を使います。別のアカウントが必要です。" },
      apiKey: { label: "API キー", hint: "Namecheap のアカウントの Profile > Tools > API Access にあります。" },
    },
  }),
  de: words({
    label: "Namecheap",
    about: "Sie brauchen dort einen API-Schlüssel und müssen diesen Server zulassen.",
    settings: {
      apiUser: { label: "API-Benutzername" },
      account: {
        label: "Konto",
        hint: "Das Konto, in dem Domains registriert werden. Lassen Sie das Feld leer, wenn es das des API-Benutzernamens ist.",
      },
      clientIp: {
        label: "IP-Adresse dieses Servers",
        hint: "Öffentliche IPv4-Adresse dieses Servers. Tragen Sie sie auch unter API Access in die Whitelist ein.",
      },
      sandbox: { label: "Testumgebung", hint: "Verwendet sandbox.namecheap.com, wofür ein eigenes Konto nötig ist." },
      apiKey: { label: "API-Schlüssel", hint: "In Ihrem Namecheap-Konto unter Profile > Tools > API Access." },
    },
  }),
  fr: words({
    label: "Namecheap",
    about: "Il vous faut une clé API, et l’accès doit y être autorisé pour ce serveur.",
    settings: {
      apiUser: { label: "Utilisateur de l’API" },
      account: {
        label: "Compte",
        hint: "Le compte dans lequel les domaines sont enregistrés. Laissez ce champ vide s’il s’agit de celui de l’utilisateur de l’API.",
      },
      clientIp: {
        label: "Adresse IP de ce serveur",
        hint: "Adresse IPv4 publique de ce serveur. Ajoutez-la aussi à la liste des adresses autorisées sous API Access.",
      },
      sandbox: {
        label: "Environnement de test",
        hint: "Utilise sandbox.namecheap.com, qui nécessite un compte distinct.",
      },
      apiKey: { label: "Clé API", hint: "Dans votre compte Namecheap, sous Profile > Tools > API Access." },
    },
  }),
  "pt-BR": words({
    label: "Namecheap",
    about: "Você precisa de uma chave de API e de liberar o acesso deste servidor lá.",
    settings: {
      apiUser: { label: "Usuário da API" },
      account: {
        label: "Conta",
        hint: "A conta em que os domínios são registrados. Deixe em branco se for a do usuário da API.",
      },
      clientIp: {
        label: "Endereço IP deste servidor",
        hint: "Endereço IPv4 público deste servidor. Inclua-o também na lista de endereços permitidos em API Access.",
      },
      sandbox: { label: "Ambiente de testes", hint: "Usa sandbox.namecheap.com, que exige uma conta separada." },
      apiKey: { label: "Chave de API", hint: "Na sua conta da Namecheap, em Profile > Tools > API Access." },
    },
  }),
});
