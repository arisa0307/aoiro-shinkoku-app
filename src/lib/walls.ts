import { manYen, yen, type ProfileSettings, type Statements, type TaxSummary } from "@/lib/accounting";

export type WallStatus = "over" | "will-exceed" | "near" | "ok";

export type Wall = {
  id: string;
  who: "親" | "自分";
  title: string;
  limitLabel: string;
  remainingSales: number;
  remainingSalary: number | null;
  status: WallStatus;
  description: string;
  // 超えたときに起こること（警告に出す）
  consequence: string;
};

// 今年の残りの月で、今のペースだと売上があといくら増えそうか
export function projectedExtraSales(statements: Statements, year: number, today = new Date()) {
  if (today.getFullYear() !== year) return 0;
  const monthsElapsed = today.getMonth() + 1;
  if (monthsElapsed >= 12 || statements.revenueTotal <= 0) return 0;
  return Math.round((statements.revenueTotal / monthsElapsed) * (12 - monthsElapsed));
}

const NEAR = 100_000;

function statusOf(remainingSales: number, remainingSalary: number | null, extra: number): WallStatus {
  if (remainingSales < 0 || remainingSalary === null) return "over";
  if (extra > 0 && remainingSales - extra < 0) return "will-exceed";
  if (Math.min(remainingSales, remainingSalary) < NEAR) return "near";
  return "ok";
}

export function buildWalls({
  year,
  tax,
  profile,
  statements,
  today,
}: {
  year: number;
  tax: TaxSummary;
  profile: ProfileSettings;
  statements: Statements;
  today?: Date;
}): Wall[] {
  const { lines, age } = tax;
  const extra = projectedExtraSales(statements, year, today);
  const walls: Wall[] = [];
  const add = (wall: Omit<Wall, "status">) =>
    walls.push({ ...wall, status: statusOf(wall.remainingSales, wall.remainingSalary, extra) });

  const minor = age.age !== null && age.age < 18;

  // 住民税（翌年度）
  add({
    id: "resident-per-capita",
    who: "自分",
    title: "住民税（均等割）がかからない",
    limitLabel: `合計所得${yen(lines.residentPerCapita.limit)}以下`,
    remainingSales: lines.residentPerCapita.remainingSales,
    remainingSalary: lines.residentPerCapita.remainingSalary,
    description: minor
      ? "18歳未満は、合計所得135万円以下なら住民税がかかりません。"
      : `住民税のうち、所得にかかわらず定額でかかる部分です。上限は住んでいる市区町村で違い（45万円・41万5千円・38万円）、設定タブで変えられます。${year + 1}年度（${year + 1}年6月から）の住民税に関係します。`,
    consequence: `${year + 1}年度の住民税の均等割（年5千円程度）がかかります。`,
  });
  if (!minor && lines.residentIncomeSplit.limit !== lines.residentPerCapita.limit) {
    add({
      id: "resident-income-split",
      who: "自分",
      title: "住民税（所得割）がかからない",
      limitLabel: `合計所得${yen(lines.residentIncomeSplit.limit)}以下`,
      remainingSales: lines.residentIncomeSplit.remainingSales,
      remainingSalary: lines.residentIncomeSplit.remainingSalary,
      description: "所得に10%の税率がかかる部分です。基準は全国共通です。",
      consequence: `${year + 1}年度の住民税の所得割がかかります。`,
    });
  } else if (!minor) {
    walls[walls.length - 1].title = "住民税がかからない";
    walls[walls.length - 1].description +=
      "所得割（所得の10%）も同じ45万円が基準なので、超えると住民税全体がかかり始めます。";
    walls[walls.length - 1].consequence = `${year + 1}年度の住民税（均等割と所得割）がかかります。`;
  }

  // 親の扶養（税金）
  if (profile.showDependentBars && !age.under16) {
    add({
      id: "dependent",
      who: "親",
      title: age.is19to22 ? "親の扶養控除（特定扶養）" : "親の扶養控除",
      limitLabel: `合計所得${manYen(lines.dependent.limit)}以下`,
      remainingSales: lines.dependent.remainingSales,
      remainingSalary: lines.dependent.remainingSalary,
      description: age.is19to22
        ? "超えても85万円までは特定親族特別控除で、親の所得税の控除額（63万円）は変わりません。ただし親の勤務先への書類（特定親族特別控除の申告書）が変わります。"
        : "超えると親の所得税・住民税の扶養控除がなくなり、親の税金が増えます。",
      consequence: age.is19to22
        ? "親の勤務先に出す書類が、扶養控除から特定親族特別控除に変わります。"
        : "親の扶養控除（所得税・住民税）がなくなり、親の税金が増えます。",
    });
    if (age.is19to22) {
      add({
        id: "specific-full",
        who: "親",
        title: "親の控除が減り始める",
        limitLabel: "合計所得85万円以下",
        remainingSales: lines.specificFull.remainingSales,
        remainingSalary: lines.specificFull.remainingSalary,
        description: "85万円を超えると、親の特定親族特別控除が段階的に減ります。",
        consequence: "親の控除が63万円から段階的に減り、親の税金が増えます。",
      });
      add({
        id: "specific-end",
        who: "親",
        title: "親の控除がなくなる",
        limitLabel: "合計所得123万円以下",
        remainingSales: lines.specificEnd.remainingSales,
        remainingSalary: lines.specificEnd.remainingSalary,
        description: `今の見込みでの親の特定親族特別控除：${yen(lines.specificEnd.parentDeduction)}（扶養控除の対象なら0円と表示）。`,
        consequence: "親の特定親族特別控除がゼロになります。",
      });
    }
  }

  // 勤労学生控除
  if (profile.isStudent) {
    add({
      id: "working-student",
      who: "自分",
      title: "勤労学生控除が使える",
      limitLabel: `合計所得${manYen(lines.workingStudent.limit)}以下`,
      remainingSales: lines.workingStudent.remainingSales,
      remainingSalary: lines.workingStudent.remainingSalary,
      description: "27万円の所得控除が受けられる範囲です。",
      consequence: "勤労学生控除（27万円）が使えなくなり、所得税がかかりやすくなります。",
    });
  }

  // 自分の所得税
  add({
    id: "income-tax",
    who: "自分",
    title: "所得税がかからない",
    limitLabel: `合計所得${yen(lines.incomeTaxZero.limit)}まで`,
    remainingSales: lines.incomeTaxZero.remainingSales,
    remainingSalary: lines.incomeTaxZero.remainingSalary,
    description: "基礎控除と、設定した所得控除の範囲内なら所得税はかかりません。",
    consequence: "所得税がかかります（源泉徴収された分があれば、そこから精算されます）。",
  });

  // 社会保険の扶養
  if (profile.showDependentBars) {
    add({
      id: "social-insurance",
      who: "親",
      title: "社会保険（健康保険）の扶養",
      limitLabel: `年間収入${manYen(lines.socialInsurance.limit)}未満`,
      remainingSales: lines.socialInsurance.remainingSales,
      remainingSalary: lines.socialInsurance.remainingSalary,
      description: `${
        profile.socialInsuranceBasis === "revenue" ? "売上" : "売上 − 経費"
      }・給与・通勤手当の合計（${yen(lines.socialInsurance.base)}）で見ています。青色申告特別控除は引けません。`,
      consequence:
        "親の健康保険の扶養から外れ、自分で国民健康保険と国民年金（学生は納付猶予あり）に入ることになります。負担が一番大きい壁です。",
    });
  }

  return walls.sort((a, b) => a.remainingSales - b.remainingSales);
}

// 警告として出す壁（超えた・超えそう・あと少し）
export function wallWarnings(walls: Wall[]) {
  return walls.filter((wall) => wall.status !== "ok");
}
