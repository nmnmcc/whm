/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  registrars: { resellerclub: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "ResellerClub",
    about: "You need an account as a reseller there, and an API key.",
    settings: {
      resellerId: { label: "Reseller ID", hint: "Shown in your profile in the ResellerClub control panel." },
      customerId: {
        label: "Customer ID",
        hint: "The customer at ResellerClub under which all domains are registered.",
      },
      sandbox: { label: "Test environment", hint: "Uses test.httpapi.com, which requires a demo account." },
      apiKey: {
        label: "API key",
        hint: "In the ResellerClub control panel under Settings > API. Allow the IP address of this server there as well.",
      },
    },
  }),
  "zh-Hans": words({
    label: "ResellerClub",
    about: "您需要那里的经销商账户和 API 密钥。",
    settings: {
      resellerId: { label: "代理商 ID", hint: "显示在 ResellerClub 控制面板的个人资料中。" },
      customerId: { label: "客户 ID", hint: "ResellerClub 中的客户，所有域名都注册在其名下。" },
      sandbox: { label: "测试环境", hint: "使用 test.httpapi.com，需要演示账户。" },
      apiKey: {
        label: "API 密钥",
        hint: "位于 ResellerClub 控制面板的 Settings > API。请在该处同时允许本服务器的 IP 地址。",
      },
    },
  }),
  "zh-Hant": words({
    label: "ResellerClub",
    about: "您需要那裡的經銷商帳戶及 API 金鑰。",
    settings: {
      resellerId: { label: "經銷商 ID", hint: "顯示於 ResellerClub 控制面板的個人資料中。" },
      customerId: { label: "客戶 ID", hint: "ResellerClub 中的客戶，所有網域都註冊在其名下。" },
      sandbox: { label: "測試環境", hint: "使用 test.httpapi.com，需要示範帳戶。" },
      apiKey: {
        label: "API 金鑰",
        hint: "位於 ResellerClub 控制面板的 Settings > API。請在該處同時允許此伺服器的 IP 位址。",
      },
    },
  }),
  ja: words({
    label: "ResellerClub",
    about: "リセラーアカウントと API キーが必要です。",
    settings: {
      resellerId: { label: "リセラー ID", hint: "ResellerClub の管理画面のプロフィールに表示されます。" },
      customerId: { label: "顧客 ID", hint: "すべてのドメインの登録先となる、ResellerClub 上の顧客です。" },
      sandbox: { label: "テスト環境", hint: "test.httpapi.com を使います。デモアカウントが必要です。" },
      apiKey: {
        label: "API キー",
        hint: "ResellerClub の管理画面の Settings > API にあります。このサーバーの IP アドレスも許可してください。",
      },
    },
  }),
  de: words({
    label: "ResellerClub",
    about: "Sie brauchen dort ein Konto als Reseller und einen API-Schlüssel.",
    settings: {
      resellerId: { label: "Reseller-ID", hint: "Steht in Ihrem Profil im Control Panel von ResellerClub." },
      customerId: {
        label: "Kundennummer",
        hint: "Das Kundenkonto bei ResellerClub, unter dem alle Domains registriert werden.",
      },
      sandbox: { label: "Testumgebung", hint: "Verwendet test.httpapi.com, wofür ein Demokonto nötig ist." },
      apiKey: {
        label: "API-Schlüssel",
        hint: "Im Control Panel von ResellerClub unter Settings > API. Geben Sie dort auch die IP-Adresse dieses Servers frei.",
      },
    },
  }),
  fr: words({
    label: "ResellerClub",
    about: "Il vous faut un compte de revendeur et une clé API.",
    settings: {
      resellerId: { label: "Numéro de revendeur", hint: "Figure dans votre profil, dans le panneau de ResellerClub." },
      customerId: {
        label: "Numéro de client",
        hint: "Le client chez ResellerClub au nom duquel tous les domaines sont enregistrés.",
      },
      sandbox: {
        label: "Environnement de test",
        hint: "Utilise test.httpapi.com, qui nécessite un compte de démonstration.",
      },
      apiKey: {
        label: "Clé API",
        hint: "Dans le panneau de ResellerClub, sous Settings > API. Autorisez-y aussi l’adresse IP de ce serveur.",
      },
    },
  }),
  "pt-BR": words({
    label: "ResellerClub",
    about: "Você precisa de uma conta de revendedor e de uma chave de API.",
    settings: {
      resellerId: { label: "ID de revenda", hint: "Aparece no seu perfil no painel da ResellerClub." },
      customerId: {
        label: "ID do cliente",
        hint: "O cliente na ResellerClub em cujo nome todos os domínios são registrados.",
      },
      sandbox: { label: "Ambiente de testes", hint: "Usa test.httpapi.com, que exige uma conta de demonstração." },
      apiKey: {
        label: "Chave de API",
        hint: "No painel da ResellerClub, em Settings > API. Libere ali também o endereço IP deste servidor.",
      },
    },
  }),
});
