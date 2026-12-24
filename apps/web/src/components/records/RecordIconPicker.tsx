import {
  RECORD_ICON_OPTIONS,
  type RecordIconKey,
} from "@poohma/shared/constants/record-icons";
import { Sparkles } from "lucide-react";
import { RECORD_ICON_COMPONENTS } from "./RecordThumbnail";

export interface RecordIconPickerProps {
  value: string;
  onChange: (icon: string) => void;
}

export function RecordIconPicker({ value, onChange }: RecordIconPickerProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="block text-[14px] font-medium text-foreground">
          アイコン設定（任意）
        </span>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[12px] text-orange-500 hover:text-orange-600 transition cursor-pointer"
          >
            自動に戻す
          </button>
        )}
      </div>

      <fieldset
        aria-label="レコードアイコンの選択"
        className="border-0 p-0 m-0 min-w-0"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain px-0.5 pt-0.5 pb-1.5">
          <button
            type="button"
            aria-pressed={value === ""}
            aria-label="自動（サイト提供画像またはデフォルトアイコン）"
            title="自動（サイト提供画像またはデフォルトアイコン）"
            onClick={() => onChange("")}
            className={`flex flex-col items-center justify-center gap-0.5 w-11 h-11 shrink-0 rounded-md border text-[10px] font-medium transition cursor-pointer ${
              value === ""
                ? "border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400 ring-1 ring-orange-500/30"
                : "border-border/70 bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>自動</span>
          </button>

          {RECORD_ICON_OPTIONS.map((option) => {
            const IconComponent =
              RECORD_ICON_COMPONENTS[option.key as RecordIconKey];
            const isSelected = value === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={isSelected}
                aria-label={option.label}
                title={option.label}
                onClick={() => onChange(option.key)}
                className={`flex items-center justify-center w-11 h-11 shrink-0 rounded-md border transition cursor-pointer ${
                  isSelected
                    ? "border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400 ring-1 ring-orange-500/30"
                    : "border-border/70 bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <IconComponent className="h-4 w-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </fieldset>

      <p className="text-[12px] text-muted-foreground leading-relaxed">
        アイコンを選択すると、サイトが提供する画像より優先して表示します。
        <br />
        「自動」の場合は、サイトの提供画像を優先します。
      </p>
    </div>
  );
}
