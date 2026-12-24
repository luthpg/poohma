import {
  DEFAULT_RECORD_ICON_KEY,
  isRecordIconKey,
  type RecordIconKey,
} from "@poohma/shared/constants/record-icons";
import {
  BookOpen,
  Building2,
  Cloud,
  CreditCard,
  Gamepad2,
  Globe,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  type LucideIcon,
  Mail,
  Plane,
  Shield,
  ShoppingBag,
  Smartphone,
  Tv,
} from "lucide-react";
import { useState } from "react";

export const RECORD_ICON_COMPONENTS: Record<RecordIconKey, LucideIcon> = {
  globe: Globe,
  "credit-card": CreditCard,
  landmark: Landmark,
  "shopping-bag": ShoppingBag,
  mail: Mail,
  tv: Tv,
  "gamepad-2": Gamepad2,
  smartphone: Smartphone,
  cloud: Cloud,
  shield: Shield,
  "building-2": Building2,
  home: Home,
  "heart-pulse": HeartPulse,
  "graduation-cap": GraduationCap,
  plane: Plane,
  "book-open": BookOpen,
};

export function getRecordIconComponent(icon?: string): LucideIcon {
  if (icon && isRecordIconKey(icon)) {
    return RECORD_ICON_COMPONENTS[icon];
  }
  return RECORD_ICON_COMPONENTS[DEFAULT_RECORD_ICON_KEY];
}

export interface RecordThumbnailProps {
  icon?: string;
  ogpImage?: string;
  alt?: string;
  size?: "card" | "header" | "list";
  className?: string;
}

/**
 * レコードのサムネイル／アイコン表示
 * 優先順位: ユーザー指定アイコン > OGP画像（読み込み失敗時はフォールバック） > デフォルトブラウザアイコン（Globe）
 */
export function RecordThumbnail({
  icon,
  ogpImage,
  alt = "",
  size = "card",
  className = "",
}: RecordThumbnailProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);

  const hasExplicitIcon = Boolean(icon && isRecordIconKey(icon));
  const imgError = Boolean(ogpImage && failedImageUrl === ogpImage);

  // 1. ユーザー指定アイコンがある場合は OGP 画像より優先表示
  if (hasExplicitIcon) {
    const IconComponent = getRecordIconComponent(icon);
    return (
      <div
        className={`flex h-full w-full items-center justify-center bg-muted text-muted-foreground/70 ${
          size === "card"
            ? "transition-transform duration-300 group-hover:scale-105"
            : ""
        } ${className}`}
        aria-hidden="true"
      >
        <IconComponent
          className={
            size === "header"
              ? "h-14 w-14 md:h-16 md:w-16 stroke-[1.5]"
              : size === "list"
                ? "h-4 w-4 stroke-[1.75]"
                : "h-10 w-10 md:h-12 md:w-12 stroke-[1.5]"
          }
        />
      </div>
    );
  }

  // 2. OGP 画像があり読み込みエラーがなければ OGP 画像を表示
  if (ogpImage && !imgError) {
    return (
      <img
        src={ogpImage}
        alt={alt}
        onError={() => setFailedImageUrl(ogpImage)}
        className={`h-full w-full object-cover ${
          size === "card"
            ? "transition-transform duration-300 group-hover:scale-105"
            : ""
        } ${className}`}
      />
    );
  }

  // 3. OGP 画像未取得・リンク切れ・URL なし時はデフォルトのブラウザアイコン（Globe）を表示
  const DefaultIcon = RECORD_ICON_COMPONENTS[DEFAULT_RECORD_ICON_KEY];
  return (
    <div
      className={`flex h-full w-full items-center justify-center bg-muted text-muted-foreground/45 ${
        size === "card"
          ? "transition-transform duration-300 group-hover:scale-105"
          : ""
      } ${className}`}
      aria-hidden="true"
    >
      <DefaultIcon
        className={
          size === "header"
            ? "h-14 w-14 md:h-16 md:w-16 stroke-[1.5]"
            : size === "list"
              ? "h-4 w-4 stroke-[1.75]"
              : "h-10 w-10 md:h-12 md:w-12 stroke-[1.5]"
        }
      />
    </div>
  );
}
