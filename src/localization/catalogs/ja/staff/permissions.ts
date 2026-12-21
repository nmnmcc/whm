import type { StaffTexts } from "../../en/staff/index.ts";

export const permissions: StaffTexts["permissions"] = {
  everything: "すべて（今後追加されるものを含む）",
  nothing: "まだありません",
  areas: {
    customers: "顧客",
    orders: "注文",
    billing: "請求",
    services: "サービスとドメイン",
    support: "サポート",
    catalog: "商品カタログ",
    content: "コンテンツ",
    reports: "レポート",
    settings: "設定",
    admins: "管理者",
    logs: "記録",
    projects: "プロジェクト",
  },
  verbs: {
    look: "閲覧",
    change: "変更",
    delete: "削除",
  },
  special: {
    "customers.close": "アカウントの閉鎖",
    "customers.access": "ログインできる人とメールを受け取る人の管理",
    "customers.act": "顧客のアカウントでの代理操作",
    "billing.refunds": "支払いの返金",
    "services.passwords": "パスワードと移管コードの表示・設定、管理パネルへのログイン",
    "services.commands": "管理パネルやレジストラへの操作の指示",
    "projects.all": "自分のものに限らないすべてのプロジェクト",
    "projects.create": "プロジェクトの作成",
    "projects.edit": "プロジェクト、その関連付けと他のスタッフの作業時間の編集",
    "projects.bill": "作業時間の請求",
    "settings.panels": "サーバーのコントロールパネルへのログイン",
  },
  granted: (area: string, what: string) => `${area}：${what}`,
};
