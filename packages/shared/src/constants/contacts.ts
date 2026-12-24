export const CONTACT_CATEGORIES = [
  "一般的なお問い合わせ",
  "機能の要望・提案",
  "不具合・障害の報告",
  "セキュリティに関するご報告",
  "運営へのご意見・ご紹介",
  "その他",
] as const;

export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];

/**
 * 管理者へのメール通知（Resend）を抑止する低優先度カテゴリ（営業・サービス紹介等）
 */
export const LOW_PRIORITY_CONTACT_CATEGORIES = [
  "運営へのご意見・ご紹介",
] as const satisfies readonly ContactCategory[];

export function isLowPriorityContactCategory(category: string): boolean {
  return (LOW_PRIORITY_CONTACT_CATEGORIES as readonly string[]).includes(
    category,
  );
}
