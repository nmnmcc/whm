import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";
import { vocabulary } from "../vocabulary.ts";

const plural = pluralOf("ja");

export const logs: StaffTexts["logs"] = {
  when: "日時",
  activities: {
    withKey: (key: string) => `キー「${key}」を使用`,
    ofOne: "1 件の顧客に関する履歴だけを表示しています。",
    ofPerson: "1 人のユーザーのログインに関する履歴だけを表示しています。",
    ofKey: "1 つの API キーを使ったプログラムの操作だけを表示しています。",
    ofAll: "すべての顧客の履歴を表示する",
    by: "実行者",
    about: (customer: string) => `対象：${customer}`,
  },
  calls: {
    intro:
      "wsctl がコントロールパネル、レジストラ、決済サービスに送った内容と、その応答です。パスワードやキーは含まれません。",
    module: "モジュール",
    result: "結果",
    failed: "失敗",
    succeeded: "成功",
    request: "リクエスト",
    response: "応答",
    search: "やり取りを検索",
    none: "記録を選ぶと、やり取りの内容が表示されます。",
    advice:
      "原因は応答に書かれています。登録したアクセス情報に誤りがあることがよくあります。関連する処理は再試行され、それでも失敗すると、失敗した処理に表示されます。",
  },
  mails: {
    intro: "パスワードやログイン用リンクなど、秘密の内容は除いて保存しています。",
    subject: "件名",
    to: "宛先",
    date: "日時",
    state: "状態",
    toCustomer: "顧客のページへ",
    states: {
      sent: "送信済み",
      returned: "不達",
      failed: "送信失敗",
      withheld: "送信保留",
    },
    search: "件名またはアドレス",
    none: "メールを選ぶと、内容が表示されます。",
    advice: {
      returned:
        "送信されましたが、メールサーバーから返送されました。以下はその理由です。このメールは誰にも読まれていません。顧客に別のアドレスを確認してください。",
      failed:
        "メールサーバーに受け付けられませんでした。wsctl が送信を断念した場合は、失敗した処理から再試行できます。",
      withheld: "送信する時点でメールの送信が停止されていました。後から送信されることはありません。",
    },
    rules: "メールの設定",
    again: "再送信",
    againIntro: (address: string) =>
      `${address} にもう一度送ります。自由に変更できます。ログのメールは元のまま残ります。`,
    sentAgain: "メールを再送信しました。",
  },
  incoming: {
    intro: "部署宛てに届いたすべてのメールと、その処理結果です。",
    search: "件名または差出人",
    from: "差出人",
    unknown: "記載なし",
    reason: "理由",
    filter: "一致したフィルター",
    ticket: "お問い合わせ",
    toTicket: "お問い合わせへ",
    outcomes: {
      opened: "新しいお問い合わせ",
      answered: "返信",
      held: "お問い合わせで確認待ち",
      ignored: "無視",
      refused: "受付拒否",
    },
    reasons: {
      automatic: "不在通知など、プログラムが送信したメールです。",
      returned:
        "送信したメールを配信できなかったという、メールサーバーからの通知です。理由はそのメールに記録されています。",
      own: "自社のアドレスから送信されたメールです。",
      filtered: "迷惑メールに該当します。",
      too_many: "同じ差出人から短時間に多数のメールが届きました。",
      dismissed: "スタッフが破棄しました。",
      unreadable: "読み取れないメールです。",
      too_large: "サイズが大きすぎます。",
      no_sender: "差出人の記載がありません。",
      empty: "引用以外の内容がありません。",
      no_department: "宛先のアドレスに該当する部署がありません。",
      customers_only: "この部署は顧客からのメールのみ受け付けます。",
      replies_only: "この部署は新しいお問い合わせをウェブサイトでのみ受け付けます。",
      ticket_closed: "お問い合わせは終了しており、メールでは再開されません。",
    },
  },
  failures: {
    intro: "何度か試しても完了しなかった処理です。原因を取り除いてから、もう一度実行してください。",
    none: "失敗した処理はありません。",
    dismiss: "破棄する",
    question: "この処理を破棄しますか？",
    consequence: "再実行されなくなります。必要な作業は手動で行ってください。",
    retryAll: "すべて再試行",
    retried: "すべて再試行しています。失敗したものは、またここに表示されます。",
    about: (task: string, subject: string) => `${task}：${subject}`,
    advice: {
      rule: "妨げになっているものを変更してから、再試行してください。",
      fault:
        "wsctl の内部でエラーが発生しました。原因はプログラムのログに記録されています。再試行してください。繰り返し起こる場合は報告してください。",
      panel: "サーバーからの応答です。稼働しているか、wsctl が接続できるか、アカウントがあるかを確認してください。",
      registrar: "レジストラからの応答です。残高と、wsctl がアカウントを利用できるかを確認してください。",
      processor: "決済サービスからの応答です。接続設定を確認してください。請求書は、ほかの方法でも支払えます。",
      accessPoint:
        "アクセスポイントからの応答です。そこでのキーと、貴社およびアカウントの Peppol ID を確認してください。",
      authority: "税務当局からの応答です。番号が確認されるまでは、番号がない場合と同じように課税されます。",
      rates: "欧州連合のデータベースから応答がありませんでした。税率はそのままです。明日もう一度問い合わせます。",
      mail: "メールサーバーからの応答です。宛先のアドレスと、wsctl が送信に使うアカウントを確認してください。",
      hook: "Webhook の送信先からの応答です。送信先のアドレスと、wsctl から送る内容を引き続き受け付けているかを確認してください。すべての送信試行は Webhook のページに表示されます。",
      plugin:
        "プラグインが、この後に行う処理を完了できませんでした。wsctl で行われたことはそのまま残ります。再試行してください。繰り返し起こる場合は、プログラムのログの内容を添えて、プラグインの開発元に報告してください。",
      mailbox:
        "メールサーバーからの応答です。メールは、wsctl が読み込めるまでサーバーに残ります。アカウントを確認してください。",
      file: "この 1 通を取り込めませんでした。メールはメールボックスに残っており、ほかのメールの取り込みには影響しません。原因が解消したら再試行してください。または、メールボックスで直接返信して削除し、この項目を取り下げてください。",
      wsctl:
        "日次処理の一部が失敗しました。詳しくはプログラムのログを確認してください。完了した処理が二重に行われることはありません。",
      store:
        "オブジェクトストレージからの応答です。バケットとキーを確認してください。移動できるまで、ファイルは元の場所に残ります。",
      backup:
        "バックアップを作成または保管できませんでした。保存先と、このサーバーに pg_dump がインストールされていることを確認してください。次のバックアップは明日作成されます。",
      prune:
        "バックアップは作成されましたが、古いものを削除できませんでした。これは保存先からの応答です。wsctl が保存先のファイルを削除できることを確認してください。次のバックアップの後に再試行されます。",
    },
  },
  mistakes: {
    intro:
      "wsctl 自体に問題が起きると、画面にコードが表示されます。そのコードをここで探せます。原因はプログラムのログにある、同じコードの行に記録されています。",
    code: "コード",
    where: "場所",
    trace: "トレース",
  },
  daily: {
    history: "実行の記録",
    parts: "処理の一覧",
    next: "次回の実行",
    tasks: vocabulary.dailyTask,
    some: (count: Count) => plural(count, { other: `${count.text} 件の処理` }),
    choose: "記録を選ぶと、行われた処理が表示されます。",
    chooseTask: "処理を選ぶと、現在の対象が表示されます。",
    allTasks: "すべての処理",
    how: "開始方法",
    by: {
      hour: "自動",
      staff: (name: string) => `${name} が実行`,
      command: "コマンドラインから実行",
    },
    progress: {
      waiting: "順番待ち",
      under_way: "実行中",
      broken_off: "中断",
    },
    broken: "実行中に wsctl が停止しました。自動またはこのページから開始した処理は、自動的に再開されます。",
    took: "所要時間",
    last: "前回",
    never: "最近の記録はありません",
    due: "現在の対象",
    dueNothing: "現在、処理するものはありません。",
    dueCount: (count: Count) => plural(count, { other: `対象は ${count.text} 件です。` }),
    dueFirst: (count: Count) => `最初の ${count.text} 件を表示しています。`,
    orderOne: "この処理を今すぐ実行する",
    order: "すべて今すぐ実行する",
    ordered: "まもなく開始します。",
    about:
      "請求書の発行、お知らせ、停止、更新は一日に一度行われます。すべて、または一つの処理だけを今すぐ実行することもできます。同じ処理が二重に行われることはありません。",
    none: "日次処理はまだ実行されていません。",
    day: "日付",
    ended: "完了",
    done: "処理済み",
    failed: "失敗",
    what: "処理",
    subject: "対象",
    trouble: "失敗した理由",
    now: "現在の状態",
    nothing: "処理するものはありませんでした。",
    nothingYet: "まだ処理されたものはありません。",
    doneCount: (count: Count) => plural(count, { other: `完了 ${count.text} 件` }),
    failedCount: (count: Count) => plural(count, { other: `失敗 ${count.text} 件` }),
    onlyFailed: "失敗したもののみ",
    late: "日次処理が予定どおりに実行されていません。wsctl が常に動作しているかご確認ください。実行されるまで、請求書の発行、督促、一時停止は行われません。",
    see: "処理の内容を見る",
  },
  today: "今日",
  yesterday: "昨日",
  toList: "一覧に戻る",
};
