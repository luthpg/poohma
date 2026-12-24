export const RECORD_ICON_OPTIONS = [
  { key: "globe", label: "ブラウザ・Web" },
  { key: "credit-card", label: "決済・カード" },
  { key: "landmark", label: "銀行・金融" },
  { key: "shopping-bag", label: "ショッピング" },
  { key: "mail", label: "メール・連絡" },
  { key: "tv", label: "動画・エンタメ" },
  { key: "gamepad-2", label: "ゲーム" },
  { key: "smartphone", label: "モバイル・アプリ" },
  { key: "cloud", label: "クラウド・IT" },
  { key: "shield", label: "セキュリティ" },
  { key: "building-2", label: "仕事・法人" },
  { key: "home", label: "生活・インフラ" },
  { key: "heart-pulse", label: "医療・健康" },
  { key: "graduation-cap", label: "教育・学習" },
  { key: "plane", label: "旅行・交通" },
  { key: "book-open", label: "書籍・ニュース" },
] as const;

export type RecordIconKey = (typeof RECORD_ICON_OPTIONS)[number]["key"];

export const RECORD_ICON_KEYS = RECORD_ICON_OPTIONS.map((item) => item.key) as [
  RecordIconKey,
  ...RecordIconKey[],
];

export const DEFAULT_RECORD_ICON_KEY: RecordIconKey = "globe";

const RECORD_ICON_KEY_SET = new Set<string>(RECORD_ICON_KEYS);

export function isRecordIconKey(value: string): value is RecordIconKey {
  return RECORD_ICON_KEY_SET.has(value);
}
