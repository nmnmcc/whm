import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("ja");

export const health: StaffTexts["health"] = {
  health: {
    well: "すべて正常",
    fine: "正常",
    check: {
      ServerSilent: "サーバー",
      DailyWorkLate: "日次処理",
      JobsWaiting: "処理の待ち時間",
      MailsOnlyLogged: "メールサーバー",
      MailsNotSent: "メールの送信",
      MailsReturned: "メールの配信",
      WorkFailed: "処理の完了",
      SystemSilent: "外部システム",
      UseUnknown: "サービスの使用量",
      FilesUnavailable: "ダウンロード",
      HookFailing: "通知",
      KeyEnding: "API キー",
      SecretEnding: "接続の認証情報",
      TestMode: "決済サービスとレジストラ",
      BackupLate: "バックアップ",
      DiskFull: "ディスクの空き",
      MailServerClosed: "メールサーバーへの接続",
      SenderUnproven: "SPF と DMARC",
      ProxyUnknown: "wsctl の前段の Web サーバー",
      ClocksApart: "時計",
      OneStepOnly: "フルアクセスの 2 段階認証",
      TaskHeldBack: "日次処理の上限",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `サーバー「${name}」が ${moment} から応答なし（${checks}）`,
    DailyWorkLate: {
      never: "日次処理が一度も実行されていません。それまで請求、督促、停止は行われません",
      since: (moment: string) => `日次処理の最終実行は ${moment} です。以降、請求、督促、停止は行われていません`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, { other: `${jobs.text} 件の処理が ${moment} から待機しています` }),
    MailsOnlyLogged: "メールサーバーがありません。メールはプログラムのログにのみ残ります",
    MailsNotSent: (mails: Count) => plural(mails, { other: `過去 7 日間のメール ${mails.text} 通が未送信です` }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        other: `直近 7 日間に不達のメール ${mails.text} 件`,
      }),
    WorkFailed: (jobs: Count) => plural(jobs, { other: `失敗した処理が ${jobs.text} 件あります` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, { other: `${name} が応答しません（1 日以内の失敗 ${calls.text} 回）` }),
    UseUnknown: (services: Count) =>
      plural(services, { other: `サービス ${services.text} 件の使用量が 2 日間不明、サーバーからの報告まで請求不可` }),
    FilesUnavailable: (files: Count) => plural(files, { other: `ダウンロードできないファイル ${files.text} 件` }),
    HookFailing: (name: string, moment: string) => `通知「${name}」は ${moment} から届いていません`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `${owner} さんの API キー「${name}」は ${moment} に期限が切れます`,
      over: (name: string, owner: string, moment: string) =>
        `${owner} さんの API キー「${name}」は ${moment} に期限が切れました`,
    },
    SecretEnding: {
      soon: (name: string, day: string) => `${name} の認証情報は ${day} に期限が切れます`,
      over: (name: string, day: string) => `${name} の認証情報は ${day} に期限が切れました`,
    },
    TestMode: (name: string) => `${name} はテストモードです`,
    BackupLate: {
      never: "バックアップがまだありません（毎日の予定）",
      since: (moment: string) => `最後のバックアップは ${moment} です（毎日の予定）`,
    },
    TaskHeldBack: (task: string, count: string, limit: string) =>
      `${task}：${count} 件が承認待ちです（上限 ${limit} 件）`,
    OneStepOnly: (admins: Count) =>
      plural(admins, { other: `フルアクセスの管理者 ${admins.text} 人がパスワードだけでログインしています` }),
    DiskFull: (free: string, size: string) => `wsctl のファイルがあるディスクの空きは ${size} のうち ${free} だけです`,
    MailServerClosed: (server: string, detail: string) => `メールサーバー ${server} に接続できません（${detail}）`,
    SenderUnproven: (domain: string, records: string) => `${domain} の DNS に ${records} のレコードがありません`,
    ProxyUnknown:
      "前段の Web サーバーが WSCTL_TRUSTED_PROXIES にありません。すべてのアクセスが同じアドレスになっています",
    ClocksApart: (seconds: Count) =>
      plural(seconds, { other: `wsctl とデータベースの時計が ${seconds.text} 秒ずれています` }),
    copy: "JSON としてコピー",
    download: "ダウンロード（JSON）",
    checkAgain: "再確認",
    checked: "すべてのシステムを確認しました",
    systems: "接続先のシステム",
    part: "コンポーネント",
    unasked: "未確認",
    day: "直近 24 時間",
    silent: (slots: Count) => plural(slots, { other: `直近 24 時間のうち 30 分単位で ${slots.text} 回応答なし` }),
    response: "応答時間",
    checkedAt: "最終確認",
    at: (server: string, part: string) => `${server}：${part}`,
    wrong: "要対応",
    value: "値",
    lastTime: "前回",
    waiting: (jobs: Count) => plural(jobs, { other: `${jobs.text} 件待機中` }),
    sized: (value: string, detail: string) => `${value}、${detail}`,
    vitals: "このインストール",
    engine: "実行環境",
    commit: "コミット",
    disk: "ディスクの空き",
    ofDisk: (free: string, size: string) => `${size} のうち ${free}`,
    dailyWork: "最後の日次処理",
    noDailyWork: "未実行",
    database: "データベースの容量",
    attachments: "添付ファイル",
    files: (files: Count, size: string) => plural(files, { other: `${files.text} 件、${size}` }),
    jobs: "待機中の処理",
    lastBackup: "最後のバックアップ",
    noBackup: "なし",
    planBackups: "バックアップを設定",
    lastUpdate: "最後の更新",
    fromTo: (from: string | null, to: string) => (from === null ? `${to} のプラグイン` : `${from} から ${to} へ`),
    backupBefore: "更新直前のバックアップ",
  },
  first: {
    all: "すべてのステップ",
    done: "完了",
    later: "任意",
    open: "未完了",
    ready: "必須の手順はすべて完了",
    left: (steps: Count) => plural(steps, { other: `必須の手順が残り ${steps.text} 件あります` }),
    go: "はじめの手順を表示",
    step: {
      company: "会社情報",
      security: "ログインの 2 段階認証",
      mail: "メール",
      taxes: "税",
      currencies: "その他の通貨",
      payment: "支払い方法",
      server: "サーバー",
      product: "商品",
      registrar: "レジストラ",
      extensions: "ドメイン拡張子",
      colleagues: "スタッフ",
      order: "最初の注文",
    },
  },
};
