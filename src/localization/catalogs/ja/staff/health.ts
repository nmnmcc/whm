import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("ja");

export const health: StaffTexts["health"] = {
  health: {
    well: "wsctl が確認する項目はすべて正常です。",
    fine: "正常な項目",
    check: {
      ServerSilent: "サーバーが応答している",
      DailyWorkLate: "日次処理が実行されている",
      JobsWaiting: "処理が時間どおりに進んでいる",
      MailsOnlyLogged: "メールサーバーが設定されている",
      MailsNotSent: "メールが送信されている",
      MailsReturned: "メールが届いている",
      WorkFailed: "断念した処理がない",
      SystemSilent: "外部システムが応答している",
      UseUnknown: "サービスの使用量がわかっている",
      HookFailing: "通知が届いている",
      KeyEnding: "まもなく期限が切れる API キーがない",
      TestMode: "決済サービスとレジストラが本番で動いている",
      BackupLate: "バックアップが作成されている",
      DiskFull: "ディスクに空きがある",
      MailServerClosed: "メールサーバーに接続できる",
      SenderUnproven: "送信元ドメインに SPF と DMARC がある",
      ProxyUnknown: "前段の Web サーバーが指定されている",
      ClocksApart: "wsctl とデータベースの時計が合っている",
      OneStepOnly: "フルアクセスの管理者が 2 段階認証を使っている",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `サーバー「${name}」は ${moment} から応答していません（${checks}）。`,
    DailyWorkLate: {
      never:
        "日次処理が一度も実行されていません。実行されるまで、請求、督促、停止は行われません。wsctl は常に動いていますか？",
      since: (moment: string) =>
        `日次処理が最後に完了したのは ${moment} です。次に実行されるまで、請求、督促、停止は行われません。wsctl は常に動いていますか？`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, { other: `${jobs.text} 件の処理が ${moment} から待機しています。wsctl は常に動いていますか？` }),
    MailsOnlyLogged:
      "メールサーバーが設定されていません。メールはプログラムのログに書き出されるだけです。送信用のメールアカウントを追加するか、wsctl の運用担当者に WSCTL_SMTP_HOST を設定してもらってください。",
    MailsNotSent: (mails: Count) =>
      plural(mails, { other: `過去 7 日間のメール ${mails.text} 通が送信できませんでした。` }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        other: `過去 7 日間のメール ${mails.text} 通が不達で返送されました。`,
      }),
    WorkFailed: (jobs: Count) => plural(jobs, { other: `${jobs.text} 件の処理を断念しました。` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        other: `${name} から最後の呼び出しへの応答がありませんでした。1 日以内に ${calls.text} 回ありました。`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        other: `従量課金のサービス ${services.text} 件について、2 日前から使用量がわかりません。サーバーから使用量を取得できるまで、その分は請求できません。`,
      }),
    HookFailing: (name: string, moment: string) => `通知「${name}」は ${moment} から届いていません。`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `${owner} さんの API キー「${name}」は ${moment} に期限が切れます。それ以降、このキーを使うプログラムは何もできなくなります。期限までに新しいキーに置き換えてください。`,
      over: (name: string, owner: string, moment: string) =>
        `${owner} さんの API キー「${name}」は ${moment} に期限が切れました。このキーを使うプログラムは何もできません。新しいキーに置き換えるか、不要であれば削除してください。`,
    },
    TestMode: (name: string) => `${name} はテストモードです。ここを通る処理はすべて本物ではありません。`,
    BackupLate: {
      never: "wsctl は毎日バックアップを作成するはずですが、まだ一度も作成していません。",
      since: (moment: string) =>
        `最後のバックアップは ${moment} に作成されました。バックアップは毎日作成されるはずです。`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, { other: `フルアクセスの管理者 ${admins.text} 人がパスワードだけでログインしています。` }),
    DiskFull: (free: string, size: string) =>
      `wsctl のファイルがあるディスクの空きは、${size} のうち ${free} だけです。いっぱいになるとファイルをアップロードできなくなり、同じディスクにあるデータベースも停止します。`,
    MailServerClosed: (server: string, detail: string) =>
      `wsctl はメールサーバー ${server} に接続できません（${detail}）。各メールの送信は約 3 時間にわたって再試行されます。wsctl の運用担当者に、WSCTL_SMTP_HOST と関連する変数を確認してもらってください。`,
    SenderUnproven: (domain: string, records: string) =>
      `メールの送信元である ${domain} の DNS に、${records} のレコードがありません。ほかのメールサーバーに拒否されたり、迷惑メールとして扱われたりすることがあります。`,
    ProxyUnknown:
      "wsctl の前段にある Web サーバーが WSCTL_TRUSTED_PROXIES に指定されていません。すべてのアクセスが同じアドレスから来ているように見えるため、数回のログイン失敗で全員がログインできなくなります。wsctl の運用担当者に設定してもらってください。",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        other: `wsctl とデータベースの時計が ${seconds.text} 秒ずれています。どちらかが誤っているため、認証コード、リンク、処理の時刻が正しくなりません。両方のサーバーの時計をネットワークの時刻に合わせてください。`,
      }),
    copy: "JSON としてコピー",
    download: "ダウンロード（JSON）",
    vitals: "動作環境",
    engine: "実行環境",
    commit: "コミット",
    disk: "ディスクの空き",
    ofDisk: (free: string, size: string) => `${size} のうち ${free}`,
    dailyWork: "最後の日次処理",
    noDailyWork: "まだ実行されていません",
    database: "データベースの容量",
    attachments: "添付ファイル",
    files: (files: Count, size: string) => plural(files, { other: `${files.text} 件、${size}` }),
    jobs: "待機中の処理",
    lastBackup: "最後のバックアップ",
    noBackup: "まだありません",
    lastUpdate: "最後の更新",
    fromTo: (from: string | null, to: string) => (from === null ? `${to} のプラグイン` : `${from} から ${to} へ`),
    backupBefore: "更新直前のバックアップ",
    backups: {
      unplanned:
        "保存先が設定されていないため、wsctl はバックアップを作成していません。設定するまでは、データベース、添付ファイルのディレクトリ、秘密鍵をご自身のバックアップに含めてください。",
      planned:
        "wsctl のバックアップには、データベースと、wsctl のサーバーにある添付ファイルが含まれます。秘密鍵は含まれません。別の場所に控えを保管してください。",
      plan: "バックアップを設定",
    },
  },
  first: {
    intro:
      "空の状態から最初の注文までの手順です。必要なものがそろうと、その手順は完了になります。あとからいつでも戻れます。",
    all: "すべてのステップ",
    done: "完了",
    later: "必要に応じて",
    open: "未完了",
    ready: "顧客を迎える準備が整いました。必要なものはすべてそろっています。",
    left: (steps: Count) => plural(steps, { other: `顧客を迎えるまで、あと ${steps.text} 件の手順が残っています。` }),
    go: "はじめの手順を表示",
    step: {
      company: {
        title: "会社情報",
        text: "名称、住所、メールアドレスは請求書とメールに記載されます。",
      },
      security: {
        title: "ログインの 2 段階認証",
        text: "サーバーの認証情報を登録する前に、フルアクセスの管理者にはパスワード以外の確認も必要にしてください。",
      },
      mail: {
        title: "メール",
        text: "wsctl がメールを送信するためのアカウントまたはサーバーです。届くかどうかはテスト送信で確認できます。",
      },
      taxes: {
        title: "税",
        text: "課税する場合のみです。設定で有効にし、税ごとにルールを追加してください。",
      },
      currencies: {
        title: "その他の通貨",
        text: "価格は複数の通貨で設定できます。インストール時の通貨はすでにあります。",
      },
      payment: {
        title: "支払い方法",
        text: "顧客が利用できる支払い方法を 1 つ以上用意します。ほかの方法はいつでも追加できます。",
      },
      server: {
        title: "サーバー",
        text: "コントロールパネルでアカウントを作成する場合に必要です。サーバーがない場合はスタッフが手作業で行います。",
      },
      product: {
        title: "商品",
        text: "販売する商品とその価格です。すぐにストアに表示されます。",
      },
      registrar: {
        title: "レジストラ",
        text: "ドメインを販売する場合に必要です。レジストラがない場合はスタッフが 1 件ずつ手作業で登録します。",
      },
      extensions: {
        title: "ドメイン拡張子",
        text: "販売する拡張子ごとに価格を設定します。",
      },
      colleagues: {
        title: "スタッフ",
        text: "役割によって、見られるものとできることが決まります。追加した人にはパスワードを設定するためのメールが届きます。",
      },
      order: {
        title: "最初の注文",
        text: "自分のストアで注文し、テストモードで支払ってみてください。顧客に何が見えるかを確認できます。",
      },
    },
  },
};
