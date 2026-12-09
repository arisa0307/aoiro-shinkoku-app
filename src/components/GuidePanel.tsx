"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  yen,
  type ProfileSettings,
  type Statements,
  type TaxSummary,
  type YearSettings,
} from "@/lib/accounting";
import { filingPeriod, LINKS } from "@/lib/guide";
import { loadGuideProgress, openExternal, saveGuideProgress } from "@/lib/storage";
import { Note } from "./ui";

export type GuideTab =
  | "entry"
  | "ledger"
  | "assets"
  | "statements"
  | "tax"
  | "settings"
  | "filing";

type Step = {
  id: string;
  where: "app" | "outside";
  title: string;
  body: ReactNode;
  tab?: { value: GuideTab; label: string };
  link?: { url: string; label: string };
  show?: boolean;
};

type Phase = {
  id: string;
  title: string;
  when: string;
  steps: Step[];
};

function Tag({ where }: { where: Step["where"] }) {
  return where === "app" ? (
    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
      アプリ
    </span>
  ) : (
    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
      アプリの外
    </span>
  );
}

export default function GuidePanel({
  year,
  profile,
  yearSettings,
  statements,
  tax,
  onOpenTab,
}: {
  year: number;
  profile: ProfileSettings;
  yearSettings: YearSettings;
  statements: Statements;
  tax: TaxSummary;
  onOpenTab: (tab: GuideTab) => void;
}) {
  const [done, setDone] = useState<string[]>([]);

  useEffect(() => {
    loadGuideProgress(year)
      .then(setDone)
      .catch(() => setDone([]));
  }, [year]);

  async function toggle(id: string) {
    const next = done.includes(id) ? done.filter((item) => item !== id) : [...done, id];
    setDone(next);
    await saveGuideProgress(year, next);
  }

  const period = filingPeriod(year);
  const hasSalary = tax.salary.annual > 0;
  const bankClosing = statements.assetClosing["普通預金"];

  const phases: Phase[] = [
    {
      id: "before",
      title: "はじめる前に",
      when: "最初の1回だけ",
      steps: [
        {
          id: "aoiro-shinsei",
          where: "outside",
          title: "開業届と青色申告承認申請書を出したか確認する",
          body: (
            <>
              青色申告をするには、税務署に「所得税の青色申告承認申請書」を出しておく必要があります。
              出す期限は、青色申告をしたい年の3月15日まで（1月16日以後に仕事を始めた場合は、始めた日から2か月以内）です。
              出していない年は白色申告になり、決算書の代わりに収支内訳書を出します。開業届（個人事業の開業・廃業等届出書）は仕事を始めてから1か月以内が目安です。
              どちらもe-Taxや郵送で出せます。
            </>
          ),
        },
        {
          id: "mynumber",
          where: "outside",
          title: "マイナンバーカードと読み取りできるスマホを用意する",
          body: (
            <>
              e-Tax（インターネットでの申告）では、マイナンバーカードと、カードを読み取れるスマホを使います。
              パソコンで申告書を作る場合も、送信のときにスマホかICカードリーダライタでカードを読み取ります。
              カードを受け取るときに決めた「署名用電子証明書のパスワード」（英数字6〜16文字）が必要なので、覚えているか確認してください。
              忘れた場合はコンビニや市区町村の窓口で再設定できます。電子証明書には有効期限もあります。
            </>
          ),
          link: { url: LINKS.smartphone, label: "国税庁：スマホとマイナンバーカードでe-Tax" },
        },
        {
          id: "settings",
          where: "app",
          title: "基本設定をする",
          body: (
            <>
              青色申告特別控除の区分、学生かどうか、扶養に入っているかを設定します。
              今の設定：{profile.blueDeductionType === 55 ? "紙で提出" : profile.blueDeductionType === 10 ? "簡易な帳簿" : "e-Taxで提出"}
              {profile.isStudent && "、学生"}
              {profile.showDependentBars && "、扶養のラインを表示"}。
            </>
          ),
          tab: { value: "settings", label: "設定を開く" },
        },
        {
          id: "opening",
          where: "app",
          title: "1月1日時点の残高を入れる",
          body: (
            <>
              報酬が振り込まれる口座の、1月1日時点の残高を「期首残高」の普通預金に入れます（通帳やネットバンキングの明細で確認できます）。
              私用の口座に振り込まれていて、その口座を帳簿に入れない場合は、売上の入金先を「個人の口座・財布」にして、期首残高は空欄のままにします。
              2年目からは「前年から引き継ぐ」ボタンで入ります。
            </>
          ),
          tab: { value: "settings", label: "設定を開く" },
        },
      ],
    },
    {
      id: "daily",
      title: "ふだんの記帳",
      when: `${year}年1月〜12月`,
      steps: [
        {
          id: "income",
          where: "app",
          title: "入金があったら「売上」を入力する",
          body: (
            <>
              通帳や入金の通知を見て、振り込まれた額をそのまま入力します。源泉徴収されている場合は、源泉徴収税額と請求額が自動で入ります。
              取引先から届く明細と源泉徴収税額が違う場合は、明細の数字に直してください。
            </>
          ),
          tab: { value: "entry", label: "入力を開く" },
        },
        {
          id: "expense",
          where: "app",
          title: "仕事で使ったお金を「経費」に入力する",
          body: (
            <>
              仕事のための交通費、本、道具などです。私用と兼ねているもの（スマホ代など）は、仕事で使う割合だけを経費にします。
              入力しない月があっても大丈夫ですが、ためずに月に1回まとめて入れると楽です。
            </>
          ),
          tab: { value: "entry", label: "入力を開く" },
        },
        {
          id: "receipts",
          where: "outside",
          title: "レシート・領収書・明細を残す",
          body: (
            <>
              紙のレシートや領収書は、月ごとに封筒やファイルにまとめて保管します。
              メールやWebで受け取った請求書・領収書（PDFなど）は、印刷するだけでなくデータのまま保存する決まりがあります。
              「2026-01_取引先名_金額.pdf」のように日付・取引先・金額が分かる名前にして、年ごとのフォルダに入れておくと、あとで探せます。
            </>
          ),
        },
        {
          id: "assets",
          where: "app",
          title: "10万円以上の物を買ったら固定資産に登録する",
          body: <>パソコンやカメラなど、仕事で使う10万円以上の物は、経費ではなく固定資産台帳に登録します。</>,
          tab: { value: "assets", label: "固定資産を開く" },
        },
        {
          id: "backup",
          where: "app",
          title: "ときどきバックアップを取る",
          body: <>データはこのパソコンの中だけにあります。数か月に1回、バックアップファイルをUSBメモリやクラウドに保存してください。</>,
          tab: { value: "settings", label: "設定を開く" },
        },
      ],
    },
    {
      id: "collect",
      title: "書類を集める",
      when: `${year}年10月〜${year + 1}年1月`,
      steps: [
        {
          id: "certificates",
          where: "outside",
          title: "控除証明書を集める",
          body: (
            <>
              10〜11月ごろに郵送で届きます。生命保険料・医療保険料の控除証明書、国民年金保険料の控除証明書、
              自分で払った国民健康保険料の金額（市区町村からの通知や領収書）などです。
              親が払っている保険料は、親の控除になるので自分では使いません。
            </>
          ),
        },
        {
          id: "gensen-slip",
          where: "outside",
          title: hasSalary ? "給与の源泉徴収票をもらう" : "給与があれば源泉徴収票をもらう",
          body: (
            <>
              アルバイトなどの給与がある場合は、勤務先から1月末までに源泉徴収票が渡されます。年の途中で辞めたバイト先の分も必要です。
              もらえない場合は勤務先に頼んでください。
            </>
          ),
        },
        {
          id: "payment-statement",
          where: "outside",
          title: "取引先の支払調書・明細と、源泉徴収税額を照らし合わせる",
          body: (
            <>
              取引先から支払調書や年間の支払明細が届いたら、アプリの源泉徴収税額の合計（いま {yen(statements.withholdingTotal)}）と比べます。
              支払調書は取引先に送る義務がないため、届かないこともあります。その場合は毎月の明細で確認できれば十分です。
            </>
          ),
          tab: { value: "statements", label: "決算書を開く" },
        },
        {
          id: "year-end-check",
          where: "app",
          title: "12月31日の残高を通帳と比べる",
          body: (
            <>
              帳簿の普通預金の12月31日の残高（いま {bankClosing === undefined ? "記録なし" : yen(bankClosing)}）が、通帳の12月31日の残高と一致するか確認します。
              合わないときは、入力し忘れた入金や、口座から払った経費がないか探します。私用の口座を帳簿に入れていない場合は不要です。
            </>
          ),
          tab: { value: "ledger", label: "総勘定元帳を開く" },
        },
      ],
    },
    {
      id: "filing",
      title: "申告書を作って送る",
      when: `${period.start}〜${period.end}`,
      steps: [
        {
          id: "year-settings",
          where: "app",
          title: "給与と控除の金額をアプリに入れる",
          body: <>集めた源泉徴収票と控除証明書の金額を「{year}年の設定」に入れると、税金の見込みが正しくなります。</>,
          tab: { value: "settings", label: "設定を開く" },
        },
        {
          id: "check-statements",
          where: "app",
          title: "申告前チェックを見て、決算書をPDFで保存する",
          body: (
            <>
              「e-Tax入力」タブの申告前チェックで、直すところがないか確認します。そのあと決算書タブの「転記メモをPDFで保存」で控えを作ります。
              いまの数字：売上 {yen(statements.revenueTotal)}、経費 {yen(statements.expenseTotal)}、所得 {yen(tax.businessIncome)}。
            </>
          ),
          tab: { value: "filing", label: "e-Tax入力を開く" },
        },
        {
          id: "kessansho",
          where: "outside",
          title: "確定申告書等作成コーナーで青色申告決算書を作る",
          body: (
            <>
              作成コーナーで「作成開始」→「決算書・収支内訳書」→「青色申告決算書（一般用）」を選びます。
              「e-Tax入力」タブの入力ナビに、入れる順番と金額が並んでいます。金額は「コピー」で貼り付けられます。
              途中で「入力データの一時保存」をすると、あとで続きから再開できます。
            </>
          ),
          link: { url: LINKS.sakusei, label: "確定申告書等作成コーナー" },
          tab: { value: "filing", label: "e-Tax入力を開く" },
        },
        {
          id: "shinkokusho",
          where: "outside",
          title: "続けて確定申告書を作る",
          body: (
            <>
              決算書を作り終えると、事業所得の金額が申告書に引き継がれます。
              そのうえで、報酬の源泉徴収税額（{yen(statements.withholdingTotal)}）、
              {hasSalary && "給与の源泉徴収票の内容、"}
              控除（社会保険料、生命保険料{profile.isStudent && "、勤労学生控除（学校名の入力が必要）"}など）を入力します。
              税金が戻ってくる場合は、振込先の口座を入力します。
              {hasSalary &&
                "会社で働いていて、副業の分の住民税を給料から天引きされたくない場合は、住民税に関する欄で「自分で納付」を選びます。"}
            </>
          ),
          link: { url: LINKS.sakusei, label: "確定申告書等作成コーナー" },
        },
        {
          id: "send",
          where: "outside",
          title: "マイナンバーカードで送信し、控えを保存する",
          body: (
            <>
              最後にマイナンバーカードを読み取って送信します。送信後に表示される受付結果（受信通知）と、
              作成した申告書・決算書のPDFを保存しておきます。期限は {period.end} です（日付は国税庁の確定申告特集で確認してください）。
              税金が戻ってくるだけの申告なら、1月から出せます。
            </>
          ),
          link: { url: LINKS.tokushu, label: "国税庁：確定申告特集" },
        },
      ],
    },
    {
      id: "after",
      title: "申告のあと",
      when: `${year + 1}年3月〜`,
      steps: [
        {
          id: "pay",
          where: "outside",
          title: tax.refund > 0 ? "還付金の入金を確認する" : "税金を納める",
          body:
            tax.refund > 0 ? (
              <>いまの見込みでは {yen(tax.refund)} が戻ってきます。申告書に書いた口座に、数週間〜1か月半ほどで振り込まれます。</>
            ) : (
              <>
                いまの見込みでは {yen(tax.payable)} を納めます。期限は申告と同じ {period.end} です。
                振替納税（口座からの引き落とし）を申し込むと、4月下旬に引き落とされます。クレジットカードやスマホアプリでも払えます。
              </>
            ),
        },
        {
          id: "parents",
          where: "outside",
          title: "扶養に入っている場合は、親に所得の額を伝える",
          body: (
            <>
              合計所得（いま {yen(tax.totalIncome)}）を伝えておくと、親が勤務先の年末調整や扶養の確認で困りません。
              扶養のラインを超えた場合は、親の勤務先への届け出が必要になることがあります。
            </>
          ),
          show: profile.showDependentBars,
        },
        {
          id: "keep",
          where: "app",
          title: "帳簿と書類を7年間保存する",
          body: (
            <>
              仕訳帳・総勘定元帳・決算書のPDF、レシートや明細は7年間の保存が必要です。
              申告が終わったらバックアップを取り、PDFと一緒に年ごとのフォルダに入れておきます。
            </>
          ),
          tab: { value: "settings", label: "設定を開く" },
        },
        {
          id: "next-year",
          where: "app",
          title: "翌年の帳簿を始める",
          body: <>画面上の年分を{year + 1}年分に切り替えて、設定タブの「{year}年から引き継ぐ」で期首残高を入れます。</>,
        },
      ],
    },
  ];

  const visibleSteps = phases.flatMap((phase) => phase.steps.filter((step) => step.show !== false));
  const doneCount = visibleSteps.filter((step) => done.includes(step.id)).length;

  return (
    <div className="space-y-6">
      <Note tone="emerald">
        {year}年分の青色申告を、1年の流れに沿ってまとめています。
        <Tag where="app" /> はこのアプリでやること、<Tag where="outside" /> は役所や書類、国税庁のサイトでやることです。
        終わったものにチェックを入れると、年分ごとに記録されます（{doneCount}/{visibleSteps.length}）。
      </Note>

      {phases.map((phase) => (
        <section key={phase.id}>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h3 className="text-lg font-bold">{phase.title}</h3>
            <span className="text-sm text-slate-500">{phase.when}</span>
          </div>
          <ol className="mt-3 space-y-3">
            {phase.steps
              .filter((step) => step.show !== false)
              .map((step) => {
                const checked = done.includes(step.id);
                return (
                  <li
                    key={step.id}
                    className={`rounded-2xl border p-4 ${
                      checked ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 h-5 w-5 shrink-0"
                        checked={checked}
                        onChange={() => toggle(step.id)}
                        aria-label={`${step.title}を完了にする`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Tag where={step.where} />
                          <span
                            className={`font-semibold ${checked ? "text-slate-400 line-through" : ""}`}
                          >
                            {step.title}
                          </span>
                        </div>
                        {!checked && (
                          <>
                            <p className="mt-2 text-sm leading-6 text-slate-700">{step.body}</p>
                            <div className="mt-3 flex flex-wrap gap-3 text-sm">
                              {step.tab && (
                                <button
                                  type="button"
                                  className="rounded-xl border border-slate-300 px-3 py-1.5 font-semibold"
                                  onClick={() => onOpenTab(step.tab!.value)}
                                >
                                  {step.tab.label}
                                </button>
                              )}
                              {step.link && (
                                <button
                                  type="button"
                                  className="rounded-xl border border-sky-300 px-3 py-1.5 font-semibold text-sky-800"
                                  onClick={() => openExternal(step.link!.url)}
                                >
                                  {step.link.label} ↗
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
          </ol>
        </section>
      ))}

      <section className="rounded-2xl border border-slate-200 p-5">
        <h3 className="text-lg font-bold">ことばの意味</h3>
        <dl className="mt-3 space-y-3 text-sm leading-6 text-slate-700">
          {[
            ["青色申告", "帳簿をきちんとつける代わりに、所得から最大65万円（2027年分からは条件により75万円）を差し引ける（青色申告特別控除）申告のしかた。事前に税務署への申請が必要です。"],
            ["所得", "売上から経費を引いた、もうけの額。税金や扶養の判定は「収入（売上）」ではなく「所得」で見ることが多いです。"],
            ["合計所得金額", "事業所得（業務委託）と給与所得（バイト）などを合計した所得。親の扶養控除などの判定に使います。"],
            ["源泉徴収", "支払う側が、報酬や給与から所得税を先に差し引いて国に納めるしくみ。確定申告で精算し、払いすぎなら戻ってきます。"],
            ["仕訳・借方・貸方", "1つの取引を「何が増えて、何が減ったか」の2つの面から記録する、複式簿記の書き方。このアプリが自動で作るので、覚えなくて大丈夫です。"],
            ["事業主貸・事業主借", "事業と私用の間のお金の行き来。個人のお金で経費を払ったら事業主借、事業の入金が個人の口座に入ったら事業主貸になります。"],
            ["減価償却", "10万円以上の物の代金を、使える年数に分けて少しずつ経費にすること。"],
            ["期首・期末", "期首は1月1日、期末は12月31日のこと。"],
            ["e-Tax・作成コーナー", "e-Taxはインターネットで申告するしくみ。作成コーナーは、国税庁のサイトで申告書を作ってe-Taxで送れるページです。"],
          ].map(([term, meaning]) => (
            <div key={term}>
              <dt className="font-semibold text-slate-950">{term}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Note>
        わからないときは、国税庁の確定申告特集にあるチャットボットや「確定申告期のよくあるお問合せ」が使えます。
        確定申告会場で直接相談することもできます（LINEでの事前予約が必要）。税務署では、記帳のしかたの相談も受け付けています。
        このアプリの数字は記帳と申告の補助です。最終的な金額は作成コーナーの計算で確認してください。
      </Note>
    </div>
  );
}
