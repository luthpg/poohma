# Design System Inspired by Vercel

## 1. Visual Theme & Atmosphere

Vercel's website is the visual thesis of developer infrastructure made invisible — a design system so restrained it borders on philosophical. The page is overwhelmingly white (`#ffffff`) with near-black (`#171717`) text, creating a gallery-like emptiness where every element earns its pixel. This isn't minimalism as decoration; it's minimalism as engineering principle. The Geist design system treats the interface like a compiler treats code — every unnecessary token is stripped away until only structure remains.

The custom Geist font family is the crown jewel. Geist Sans uses aggressive negative letter-spacing (-2.4px to -2.88px at display sizes), creating headlines that feel compressed, urgent, and engineered — like code that's been minified for production. At body sizes, the tracking relaxes but the geometric precision persists. Geist Mono completes the system as the monospace companion for code, terminal output, and technical labels. Both fonts enable OpenType `"liga"` (ligatures) globally, adding a layer of typographic sophistication that rewards close reading.

What distinguishes Vercel from other monochrome design systems is its shadow-as-border philosophy. Instead of traditional CSS borders, Vercel uses `box-shadow: 0px 0px 0px 1px rgba(0,0,0,0.08)` — a zero-offset, zero-blur, 1px-spread shadow that creates a border-like line without the box model implications. This technique allows borders to exist in the shadow layer, enabling smoother transitions, rounded corners without clipping, and a subtler visual weight than traditional borders. The entire depth system is built on layered, multi-value shadow stacks where each layer serves a specific purpose: one for the border, one for soft elevation, one for ambient depth.

**Key Characteristics:**

- Geist Sans with extreme negative letter-spacing (-2.4px to -2.88px at display) — text as compressed infrastructure
- Geist Mono for code and technical labels with OpenType `"liga"` globally
- Shadow-as-border technique: `box-shadow 0px 0px 0px 1px` replaces traditional borders throughout
- Multi-layer shadow stacks for nuanced depth (border + elevation + ambient in single declarations)
- Near-pure white canvas with `#171717` text — not quite black, creating micro-contrast softness
- Workflow-specific accent colors: Ship Red (`#ff5b4f`), Preview Pink (`#de1d8d`), Develop Blue (`#0a72ef`)
- Focus ring system using `hsla(212, 100%, 48%, 1)` — a saturated blue for accessibility
- Pill badges (9999px) with tinted backgrounds for status indicators

## 2. Color Palette & Roles

### Brand Identity (PoohMa Signature)

- **PoohMa Orange** (`#f97316` / Tailwind `orange-500`): アプリケーション全体のシグネチャーブランドカラー。ハチミツを想起させる温かみと安心感を象徴する核となるカラー。
  - 用途: ブランドロゴ、アプリアイコン、フォーム変更インジケーター（アクセントバー）、未承認申請インジケーター（ヘッダーアバター右上の点灯ランプ＋パルスアニメーション）、重要ハイライト、ブランドシンボル。
  - 特性: モノクロ・ミニマルな Geist デザインシステムの中で、PoohMa 独自のアイデンティティと親しみやすさを際立たせる。

### Primary

- **Vercel Black** (`#171717`): Primary text, headings, dark surface backgrounds. Not pure black — the slight warmth prevents harshness.
- **Pure White** (`#ffffff`): Page background, card surfaces, button text on dark.
- **True Black** (`#000000`): Secondary use, `--geist-console-text-color-default`, used in specific console/code contexts.

### Workflow Accent Colors

- **Ship Red** (`#ff5b4f`): `--ship-text`, the "ship to production" workflow step — warm, urgent coral-red.
- **Preview Pink** (`#de1d8d`): `--preview-text`, the preview deployment workflow — vivid magenta-pink.
- **Develop Blue** (`#0a72ef`): `--develop-text`, the development workflow — bright, focused blue.

### Console / Code Colors

- **Console Blue** (`#0070f3`): `--geist-console-text-color-blue`, syntax highlighting blue.
- **Console Purple** (`#7928ca`): `--geist-console-text-color-purple`, syntax highlighting purple.
- **Console Pink** (`#eb367f`): `--geist-console-text-color-pink`, syntax highlighting pink.

### Interactive

- **Link Blue** (`#0072f5`): Primary link color with underline decoration.
- **Focus Blue** (`hsla(212, 100%, 48%, 1)`): `--ds-focus-color`, focus ring on interactive elements.
- **Ring Blue** (`rgba(147, 197, 253, 0.5)`): `--tw-ring-color`, Tailwind ring utility.

### Neutral Scale

- **Gray 900** (`#171717`): Primary text, headings, nav text.
- **Gray 600** (`#4d4d4d`): Secondary text, description copy.
- **Gray 500** (`#666666`): Tertiary text, muted links.
- **Gray 400** (`#808080`): Placeholder text, disabled states.
- **Gray 100** (`#ebebeb`): Borders, card outlines, dividers.
- **Gray 50** (`#fafafa`): Subtle surface tint, inner shadow highlight.

### Surface & Overlay

- **Overlay Backdrop** (`hsla(0, 0%, 98%, 1)`): `--ds-overlay-backdrop-color`, modal/dialog backdrop.
- **Selection Text** (`hsla(0, 0%, 95%, 1)`): `--geist-selection-text-color`, text selection highlight.
- **Badge Blue Bg** (`#ebf5ff`): Pill badge background, tinted blue surface.
- **Badge Blue Text** (`#0068d6`): Pill badge text, darker blue for readability.

### Shadows & Depth

- **Border Shadow** (`rgba(0, 0, 0, 0.08) 0px 0px 0px 1px`): The signature — replaces traditional borders.
- **Subtle Elevation** (`rgba(0, 0, 0, 0.04) 0px 2px 2px`): Minimal lift for cards.
- **Card Stack** (`rgba(0,0,0,0.08) 0px 0px 0px 1px, rgba(0,0,0,0.04) 0px 2px 2px, rgba(0,0,0,0.04) 0px 8px 8px -8px, #fafafa 0px 0px 0px 1px`): Full multi-layer card shadow.
- **Ring Border** (`rgb(235, 235, 235) 0px 0px 0px 1px`): Light gray ring-border for tabs and images.

## 3. Typography Rules

### Font Family

- **Primary**: `Geist`, with fallbacks: `Arial, Apple Color Emoji, Segoe UI Emoji, Segoe UI Symbol`
- **Monospace**: `Geist Mono`, with fallbacks: `ui-monospace, SFMono-Regular, Roboto Mono, Menlo, Monaco, Liberation Mono, DejaVu Sans Mono, Courier New`
- **OpenType Features**: `"liga"` enabled globally on all Geist text; `"tnum"` for tabular numbers on specific captions.

### Hierarchy

| Role              | Font       | Size           | Weight  | Line Height       | Letter Spacing    | Notes                                         |
| ----------------- | ---------- | -------------- | ------- | ----------------- | ----------------- | --------------------------------------------- |
| Display Hero      | Geist      | 48px (3.00rem) | 600     | 1.00–1.17 (tight) | -2.4px to -2.88px | Maximum compression, billboard impact         |
| Section Heading   | Geist      | 40px (2.50rem) | 600     | 1.20 (tight)      | -2.4px            | Feature section titles                        |
| Sub-heading Large | Geist      | 32px (2.00rem) | 600     | 1.25 (tight)      | -1.28px           | Card headings, sub-sections                   |
| Sub-heading       | Geist      | 32px (2.00rem) | 400     | 1.50              | -1.28px           | Lighter sub-headings                          |
| Card Title        | Geist      | 24px (1.50rem) | 600     | 1.33              | -0.96px           | Feature cards                                 |
| Card Title Light  | Geist      | 24px (1.50rem) | 500     | 1.33              | -0.96px           | Secondary card headings                       |
| Body Large        | Geist      | 20px (1.25rem) | 400     | 1.80 (relaxed)    | normal            | Introductions, feature descriptions           |
| Body              | Geist      | 18px (1.13rem) | 400     | 1.56              | normal            | Standard reading text                         |
| Body Small        | Geist      | 16px (1.00rem) | 400     | 1.50              | normal            | Standard UI text                              |
| Body Medium       | Geist      | 16px (1.00rem) | 500     | 1.50              | normal            | Navigation, emphasized text                   |
| Body Semibold     | Geist      | 16px (1.00rem) | 600     | 1.50              | -0.32px           | Strong labels, active states                  |
| Button / Link     | Geist      | 14px (0.88rem) | 500     | 1.43              | normal            | Buttons, links, captions                      |
| Button Small      | Geist      | 14px (0.88rem) | 400     | 1.00 (tight)      | normal            | Compact buttons                               |
| Caption           | Geist      | 12px (0.75rem) | 400–500 | 1.33              | normal            | Metadata, tags                                |
| Mono Body         | Geist Mono | 16px (1.00rem) | 400     | 1.50              | normal            | Code blocks                                   |
| Mono Caption      | Geist Mono | 13px (0.81rem) | 500     | 1.54              | normal            | Code labels                                   |
| Mono Small        | Geist Mono | 12px (0.75rem) | 500     | 1.00 (tight)      | normal            | `text-transform: uppercase`, technical labels |
| Micro Badge       | Geist      | 7px (0.44rem)  | 700     | 1.00 (tight)      | normal            | `text-transform: uppercase`, tiny badges      |

### Principles

- **Compression as identity**: Geist Sans at display sizes uses -2.4px to -2.88px letter-spacing — the most aggressive negative tracking of any major design system. This creates text that feels _minified_, like code optimized for production. The tracking progressively relaxes as size decreases: -1.28px at 32px, -0.96px at 24px, -0.32px at 16px, and normal at 14px.
- **Ligatures everywhere**: Every Geist text element enables OpenType `"liga"`. Ligatures aren't decorative — they're structural, creating tighter, more efficient glyph combinations.
- **Three weights, strict roles**: 400 (body/reading), 500 (UI/interactive), 600 (headings/emphasis). No bold (700) except for tiny micro-badges. This narrow weight range creates hierarchy through size and tracking, not weight.
- **Mono for identity**: Geist Mono in uppercase with `"tnum"` or `"liga"` serves as the "developer console" voice — compact technical labels that connect the marketing site to the product.

## 4. Component Stylings

### Buttons

**Primary White (Shadow-bordered)**

- Background: `#ffffff`
- Text: `#171717`
- Padding: 0px 6px (minimal — content-driven width)
- Radius: 6px (subtly rounded)
- Shadow: `rgb(235, 235, 235) 0px 0px 0px 1px` (ring-border)
- Hover: background shifts to `var(--ds-gray-1000)` (dark)
- Focus: `2px solid var(--ds-focus-color)` outline + `var(--ds-focus-ring)` shadow
- Use: Standard secondary button

**Primary Dark (Inferred from Geist system)**

- Background: `#171717`
- Text: `#ffffff`
- Padding: 8px 16px
- Radius: 6px
- Use: Primary CTA ("Start Deploying", "Get Started")

**Primary Action Button (Orange CTA - Button Specific)**

PoohMa のブランドカラー本体（`#f97316` / orange-500：ロゴや変更インジケーター等のシグネチャー）と調和を保ちつつ、ボタン内の白文字の視認性（WCAGコントラスト比）およびモバイル操作性を担保するための**ボタン限定の専用スタイル**：

- Background: `#ea580c` (orange-600), Hover: `#c2410c` (orange-700)
- Text: `#ffffff`
- Font: `font-semibold text-xs sm:text-[14px]` (コントラスト比 3.56:1、太字UI要素/ラージテキスト基準 3:1 クリア)
- Padding & Sizing: `px-4 sm:px-6 py-2 sm:py-2.5 min-h-[44px]` (NFR-UX-04 の最小タップ領域 44px 準拠)
- Radius: 6px
- Use: レコード関連フローの主要送信・決定アクション限定（"登録する", "保存する", "編集する"）

**Pill Button / Badge**

- Background: `#ebf5ff` (tinted blue)
- Text: `#0068d6`
- Padding: 0px 10px
- Radius: 9999px (full pill)
- Font: 12px weight 500
- Use: Status badges, tags, feature labels

**Large Pill (Navigation)**

- Background: transparent or `#171717`
- Radius: 64px–100px
- Use: Tab navigation, section selectors

### Cards & Containers

- Background: `#ffffff`
- Border: via shadow — `rgba(0, 0, 0, 0.08) 0px 0px 0px 1px`
- Radius: 8px (standard), 12px (featured/image cards)
- Shadow stack: `rgba(0,0,0,0.08) 0px 0px 0px 1px, rgba(0,0,0,0.04) 0px 2px 2px, #fafafa 0px 0px 0px 1px`
- Image cards: `1px solid #ebebeb` with 12px top radius
- Hover: subtle shadow intensification

### Inputs & Forms

- Radio: standard styling with focus `var(--ds-gray-200)` background
- Focus shadow: `1px 0 0 0 var(--ds-gray-alpha-600)`
- Focus outline: `2px solid var(--ds-focus-color)` — consistent blue focus ring
- Border: via shadow technique, not traditional border

**Full-width Search Bar (Dashboard)**

- Container: `relative flex-1`
- Search Icon: `absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none`
- Input: `w-full rounded-md bg-card pl-10 pr-10 py-2.5 h-10 text-base md:text-[14px] shadow-border focus:outline-none focus:ring-2 focus:ring-orange-500/50 transition-shadow`
- Clear Button: `absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground cursor-pointer`
- Characteristics: 手動検索ボタンを撤去し、フルワイド100%幅で250msデバウンス自動検索を提供。

**Integrated Scope & Tag Filter Bar (Dashboard)**

- Container: `flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 min-w-0`
- Scope Chip (shadcn/ui DropdownMenu):
  - Height: `h-[30px]` / `h-8`（ピル型 `rounded-full`、幅 約 85px〜105px）
  - Status Style:
    - すべて (`all`): `bg-card text-foreground border-border/60 hover:bg-accent`
    - 自分のみ (`personal`): `bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/60`（個人・プライベートを明確に示すエメラルドカラー）
    - 共有中 (`shared`): `bg-blue-100/60 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-500/30`
- Separator: `h-4 w-[1px] bg-border/60 shrink-0`
- Ownership Badges: ダッシュボード（リスト/カード）およびレコード詳細画面の所有権バッジも同一テーマに統一（共有中: Blue / 自分のみ: Emerald）。
- Tag Cloud: 残り全幅をスムーズに横スクロール。モバイル（375px幅）でも縦方向をわずか36px（1行）に抑え、タグ領域に約268pxの広いスワイプ領域を確保。

**Visual Accent Bar (Form Modification Indicator)**

- Container: `relative pl-3.5`（編集画面では常に左余白 14px を確保し、レイアウトシフト＝ガタつきを完全防止）
- Indicator Bar: `before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-1 before:bg-orange-500 before:rounded-full before:transition-all before:duration-200`
- State:
  - 未変更時: `before:opacity-0 before:scale-y-50`（非表示だが余白は維持）
  - 変更時: `before:opacity-100 before:scale-y-100`（ブランドオレンジバーが出現）
- 新規作成時（`new.tsx`）: 変更の概念が存在しないため、インジケーターおよび左余白を完全抑止（`pl-0`）。

### Fixed Action Footer (Service Records)

レコード詳細閲覧、レコード編集、新規登録の3画面において、下部アクションバーの体験・配置を統一：

- Container: `fixed bottom-0 left-0 right-0 z-20 border-t border-border/80 bg-background/95 backdrop-blur-md px-4 py-2.5 sm:px-6 sm:py-3.5 shadow-[0_-4px_12px_rgba(0,0,0,0.05)] dark:shadow-[0_-4px_12px_rgba(0,0,0,0.3)] pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:pb-[max(0.875rem,env(safe-area-inset-bottom))]`
- Content Width: `max-w-4xl mx-auto flex items-center justify-between`
- Button Alignment & Tap Targets:
  - **右端 (Primary)**: Submit相当（登録・保存・編集）をオレンジPrimaryボタンスタイル（`min-h-[44px]`）で右端に配置。
  - **右隣 (Secondary)**: キャンセルボタン（`min-h-[44px]`）をメインボタンの左隣に配置。
  - **左端 (Destructive / Safety Combo)**:
    - レコード編集・新規作成: 削除ボタンを左端に隔離配置（誤タップ防止）。モバイル（`< sm`）ではゴミ箱アイコン単体（`min-h-[44px] min-w-[44px]` で 44px 以上のタップ領域を確保）、PCではアイコン＋テキスト。
    - レコード詳細閲覧: 誤削除事故を防ぐ安全動線として**コンボボタン（スプリットボタン）**を採用。メインアクションは「アーカイブ（退避）」とし、右側の小ボタンからドロップダウンメニューを展開して「完全に削除する...」を選択可能。アーカイブ済みレコードの場合は「利用を再開」ボタンスタイルへ反転。
  - **フッター内共有切替 (Share Toggle)**:
    - レコード詳細フッター内（左側アクション群）に、未共有時は「家族と共有」、共有時は「個人レコードにする（確認ダイアログ付き）」ボタンを統合配置。編集画面へ入ることなくワンタップで所有権を相互切替可能。
- Main Scroll Offset: メインコンテンツ末尾に `pb-24 sm:pb-32` のスクロール余白を常時確保。

### Archive & Status Badges (Color Tokens)

- **アーカイブバッジ / バナー (Amber)**:
  - バッジ: `bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-500/30`
  - 詳細画面アーカイブ警告バナー: `border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200`
  - 確認ダイアログ Primary CTA: ダークモード対応のアンバー背景（`dark:bg-amber-600 dark:hover:bg-amber-500`）
- **ステータス切替セレクト (Dashboard Toolbar)**:
  - 一覧ツールバーのソートセレクト横に配置されるコンパクトSelect（「利用中」「アーカイブ」「すべて」）。
  - レコード0件時でもツールバーを描画し、ステータスセレクトのみ操作可能（一括選択・ビュー切替は `disabled`）。空状態（`DashboardEmptyState`）には「利用中のレコードを表示」クイック復帰リンクを装備。

### Navigation

- Clean horizontal nav on white, sticky
- PoohMa logotype left-aligned, responsive sizing
- Links: Geist 14px weight 500, `#171717` text
- Active: weight 600 or underline
- User Menu & Notification Indicator:
  - アバター右上に未処理参加申請（pending requests）の点灯ランプ（`bg-orange-500` + `animate-ping` によるパルスハイライト）を表示。
  - メニュー内の「家族管理」項目に未処理件数バッジ（`bg-orange-50 text-orange-700`）を付与。
- Smart SubHeader (`SubHeader.tsx`):
  - レコード詳細画面、アカウント設定画面、一括データ管理画面等で画面上部に吸着するセカンダリヘッダー。
  - 下スクロール時に親ヘッダー裏へスムーズに退避（`-translate-y-full`）、上スクロールまたは親ヘッダータップで即座に再出現（`translate-y-0`、`transition-transform duration-200`）。
  - 安全な戻るボタン（TanStack Router の `useCanGoBack()` 判定による適切なフォールバック）を標準装備。非表示時は `inert` 属性によりフォーカス対象外となる。
- Mobile: hamburger / user menu dropdown

### Image Treatment

- Product screenshots with `1px solid #ebebeb` border
- Top-rounded images: `12px 12px 0px 0px` radius
- Dashboard/code preview screenshots dominate feature sections
- Soft gradient backgrounds behind hero images (pastel multi-color)

### Distinctive Components

**Workflow Pipeline**

- Three-step horizontal pipeline: Develop → Preview → Ship
- Each step has its own accent color: Blue → Pink → Red
- Connected with lines/arrows
- The visual metaphor for Vercel's core value proposition

**Trust Bar / Logo Grid**

- Company logos (Perplexity, ChatGPT, Cursor, etc.) in grayscale
- Horizontal scroll or grid layout
- Subtle `#ebebeb` border separation

**Metric Cards**

- Large number display (e.g., "10x faster")
- Geist 48px weight 600 for the metric
- Description below in gray body text
- Shadow-bordered card container

## 5. Layout Principles

### Spacing System

- Base unit: 8px
- Scale: 1px, 2px, 3px, 4px, 5px, 6px, 8px, 10px, 12px, 14px, 16px, 32px, 36px, 40px
- Notable gap: jumps from 16px to 32px — no 20px or 24px in primary scale

### Grid & Container

- Max content width: approximately 1200px
- Hero: centered single-column with generous top padding
- Feature sections: 2–3 column grids for cards
- Full-width dividers using `border-bottom: 1px solid #171717`
- Code/dashboard screenshots as full-width or contained with border

### Whitespace Philosophy

- **Gallery emptiness**: Massive vertical padding between sections (80px–120px+). The white space IS the design — it communicates that Vercel has nothing to prove and nothing to hide.
- **Compressed text, expanded space**: The aggressive negative letter-spacing on headlines is counterbalanced by generous surrounding whitespace. The text is dense; the space around it is vast.
- **Section rhythm**: White sections alternate with white sections — there's no color variation between sections. Separation comes from borders (shadow-borders) and spacing alone.

### Border Radius Scale

- Micro (2px): Inline code snippets, small spans
- Subtle (4px): Small containers
- Standard (6px): Buttons, links, functional elements
- Comfortable (8px): Cards, list items
- Image (12px): Featured cards, image containers (top-rounded)
- Large (64px): Tab navigation pills
- XL (100px): Large navigation links
- Full Pill (9999px): Badges, status pills, tags
- Circle (50%): Menu toggle, avatar containers

## 6. Depth & Elevation

| Level                 | Treatment                                                                  | Use                                        |
| --------------------- | -------------------------------------------------------------------------- | ------------------------------------------ |
| Flat (Level 0)        | No shadow                                                                  | Page background, text blocks               |
| Ring (Level 1)        | `rgba(0,0,0,0.08) 0px 0px 0px 1px`                                         | Shadow-as-border for most elements         |
| Light Ring (Level 1b) | `rgb(235,235,235) 0px 0px 0px 1px`                                         | Lighter ring for tabs, images              |
| Subtle Card (Level 2) | Ring + `rgba(0,0,0,0.04) 0px 2px 2px`                                      | Standard cards with minimal lift           |
| Full Card (Level 3)   | Ring + Subtle + `rgba(0,0,0,0.04) 0px 8px 8px -8px` + inner `#fafafa` ring | Featured cards, highlighted panels         |
| Focus (Accessibility) | `2px solid hsla(212, 100%, 48%, 1)` outline                                | Keyboard focus on all interactive elements |

**Shadow Philosophy**: Vercel has arguably the most sophisticated shadow system in modern web design. Rather than using shadows for elevation in the traditional Material Design sense, Vercel uses multi-value shadow stacks where each layer has a distinct architectural purpose: one creates the "border" (0px spread, 1px), another adds ambient softness (2px blur), another handles depth at distance (8px blur with negative spread), and an inner ring (`#fafafa`) creates the subtle highlight that makes the card "glow" from within. This layered approach means cards feel built, not floating.

### Decorative Depth

- Hero gradient: soft, pastel multi-color gradient wash behind hero content (barely visible, atmospheric)
- Section borders: `1px solid #171717` (full dark line) between major sections
- No background color variation — depth comes entirely from shadow layering and border contrast

## 7. Do's and Don'ts

### Do

- Use Geist Sans with aggressive negative letter-spacing at display sizes (-2.4px to -2.88px at 48px)
- Use shadow-as-border (`0px 0px 0px 1px rgba(0,0,0,0.08)`) instead of traditional CSS borders
- Enable `"liga"` on all Geist text — ligatures are structural, not optional
- Use the three-weight system: 400 (body), 500 (UI), 600 (headings)
- Apply workflow accent colors (Red/Pink/Blue) only in their workflow context
- Use multi-layer shadow stacks for cards (border + elevation + ambient + inner highlight)
- Keep the color palette achromatic — grays from `#171717` to `#ffffff` are the system
- Use `#171717` instead of `#000000` for primary text — the micro-warmth matters

### Don't

- Don't use positive letter-spacing on Geist Sans — it's always negative or zero
- Don't use weight 700 (bold) on body text — 600 is the maximum, used only for headings
- Don't use traditional CSS `border` on cards — use the shadow-border technique
- Don't introduce warm colors (oranges, yellows, greens) into the UI chrome
- Don't apply the workflow accent colors (Ship Red, Preview Pink, Develop Blue) decoratively
- Don't use heavy shadows (> 0.1 opacity) — the shadow system is whisper-level
- Don't increase body text letter-spacing — Geist is designed to run tight
- Don't use pill radius (9999px) on primary action buttons — pills are for badges/tags only
- Don't skip the inner `#fafafa` ring in card shadows — it's the glow that makes the system work

## 8. Responsive Behavior

### Breakpoints

| Name          | Width       | Key Changes                          |
| ------------- | ----------- | ------------------------------------ |
| Mobile Small  | <400px      | Tight single column, minimal padding |
| Mobile        | 400–600px   | Standard mobile, stacked layout      |
| Tablet Small  | 600–768px   | 2-column grids begin                 |
| Tablet        | 768–1024px  | Full card grids, expanded padding    |
| Desktop Small | 1024–1200px | Standard desktop layout              |
| Desktop       | 1200–1400px | Full layout, maximum content width   |
| Large Desktop | >1400px     | Centered, generous margins           |

### Touch Targets

- Buttons use comfortable padding (8px–16px vertical)
- Navigation links at 14px with adequate spacing
- Pill badges have 10px horizontal padding for tap targets
- Mobile menu toggle uses 50% radius circular button

### Collapsing Strategy

- Hero: display 48px → scales down, maintains negative tracking proportionally
- Navigation: horizontal links + CTAs → hamburger menu
- Feature cards: 3-column → 2-column → single column stacked
- Code screenshots: maintain aspect ratio, may horizontally scroll
- Trust bar logos: grid → horizontal scroll
- Footer: multi-column → stacked single column
- Section spacing: 80px+ → 48px on mobile

### Image Behavior

- Dashboard screenshots maintain border treatment at all sizes
- Hero gradient softens/simplifies on mobile
- Product screenshots use responsive images with consistent border radius
- Full-width sections maintain edge-to-edge treatment

## 9. Agent Prompt Guide

### Quick Color Reference

- Primary CTA: Vercel Black (`#171717`)
- Background: Pure White (`#ffffff`)
- Heading text: Vercel Black (`#171717`)
- Body text: Gray 600 (`#4d4d4d`)
- Border (shadow): `rgba(0, 0, 0, 0.08) 0px 0px 0px 1px`
- Link: Link Blue (`#0072f5`)
- Focus ring: Focus Blue (`hsla(212, 100%, 48%, 1)`)

### Example Component Prompts

- "Create a hero section on white background. Headline at 48px Geist weight 600, line-height 1.00, letter-spacing -2.4px, color #171717. Subtitle at 20px Geist weight 400, line-height 1.80, color #4d4d4d. Dark CTA button (#171717, 6px radius, 8px 16px padding) and ghost button (white, shadow-border rgba(0,0,0,0.08) 0px 0px 0px 1px, 6px radius)."
- "Design a card: white background, no CSS border. Use shadow stack: rgba(0,0,0,0.08) 0px 0px 0px 1px, rgba(0,0,0,0.04) 0px 2px 2px, #fafafa 0px 0px 0px 1px. Radius 8px. Title at 24px Geist weight 600, letter-spacing -0.96px. Body at 16px weight 400, #4d4d4d."
- "Build a pill badge: #ebf5ff background, #0068d6 text, 9999px radius, 0px 10px padding, 12px Geist weight 500."
- "Create navigation: white sticky header. Geist 14px weight 500 for links, #171717 text. Dark pill CTA 'Start Deploying' right-aligned. Shadow-border on bottom: rgba(0,0,0,0.08) 0px 0px 0px 1px."
- "Design a workflow section showing three steps: Develop (text color #0a72ef), Preview (#de1d8d), Ship (#ff5b4f). Each step: 14px Geist Mono uppercase label + 24px Geist weight 600 title + 16px weight 400 description in #4d4d4d."

### Iteration Guide

1. Always use shadow-as-border instead of CSS border — `0px 0px 0px 1px rgba(0,0,0,0.08)` is the foundation
2. Letter-spacing scales with font size: -2.4px at 48px, -1.28px at 32px, -0.96px at 24px, normal at 14px
3. Three weights only: 400 (read), 500 (interact), 600 (announce)
4. Color is functional, never decorative — workflow colors (Red/Pink/Blue) mark pipeline stages only
5. The inner `#fafafa` ring in card shadows is what gives Vercel cards their subtle inner glow
6. Geist Mono uppercase for technical labels, Geist Sans for everything else

---

## 10. Chrome 拡張機能 & 連携画面デザイン仕様 (Side Panel & Web Sync)

### 10.1 Side Panel UI (`apps/extension/entrypoints/sidepanel`)

- **世界観とトーン**: Web アプリと 100% 同一の Geist デザインシステム、PoohMa Orange、Vercel 哲学の shadow-as-border、角丸 6px（`--radius: 6px`）を採用。
- **絵文字の完全排除**: 🐻 などの装飾的絵文字は全廃。公式ロゴ（`/poohma_icon.png`）および Lucide アイコン（`<ShieldCheck />`, `<KeyRound />`, `<PencilSparkles />` 等）を使用。
- **未認証ステート**: 簡潔で親しみやすいカードレイアウト、シンプルな「ログイン」ボタン（クリックで nonce 採番・Web 同期タブ起動）。待機中は60秒自律タイムアウトおよび「連携をキャンセル」ボタンを提供し、タブ放置時や失敗時でも即座に再試行可能。
- **パスコードロック解除 & オートロック**: パスコード表示/非表示トグル、指数バックオフ試行制限カウントダウン（「試行制限中です。残り X 秒お待ちください」）。5分無操作（またはサイドパネル非表示後の復帰）による自律オートロックを採用し、不要な手動ロックボタンは撤廃。
- **解除済み通常画面**:
  - ヘッダー: 公式アイコン、サブアカウント切り替えドロップダウン（複数アカウント保持時）、更新・ログアウトのアクション。
  - インクリメンタル検索バー: 即座に他サイトのアカウントも絞り込み可能。
  - サイト一致カード: 閲覧中 URL と一致するレコードを最上部に表示。登録ホスト名を控えめに表示し、ルートドメイン一致・サブドメイン一部一致（Tier 2 / Tier 3）の場合はアンバー系の「関連ドメイン」バッジを明示。Web互換の `CopyButton`（「コピー」「コピー済」ラベル、44pxタップ領域、緑のチェック）、ページ自動入力（`<PencilSparkles />`：検索表示やポート不一致等で閲覧中サイトと非互換な場合はボタン非活性＋理由ツールチップ表示）、ヒント伏字（`••••••••`）とオンデマンド復号トグル。
  - ダークモード: OSのデバイス設定（`prefers-color-scheme`）にリアルタイム追従し、Web同期時に引き継がれたテーマ設定にも調和。
  - 未登録サイト対応: 「このサイトを PoohMa に追加」導線（`/records/new?url=...` 起動）。

### 10.2 Web 同期画面 (`apps/web/src/routes/(public)/auth.extension-sync.tsx`)

- **ユーザー主導の信頼性**: 勝手にタブを閉じる（`window.close()`）動作を廃止し、明示的な「このタブを閉じる」ボタンおよび「ダッシュボードへ移動」リンクを提供。
- **使用済みリンクの親切なハンドリング**: 連携成功後にリロードや再アクセスされた場合、内部エラーにせず「この認証リンクは既に使用されています」というガイダンスとトップページへの導線を表示。
- **平穏な通知文言**: 恐怖を煽る「不正な」を廃止し、「無効な連携リクエストです」などの平穏で安全な表現に統一。
- **同期インジケーター**: `<ShieldCheck />` と HoneyPotLoader による滑らかな認証セッション確立体験。テーマ設定（`theme`）も拡張機能へ自動受け渡し。8秒後の手動再試行時には前回のタイマー・ACKリスナーを即座に破棄（`attemptCleanupRef`）し、タイマー競合（Race condition）を防止。

※ 拡張機能の認証方式の選定および Chrome Web Store 審査に関する位置付けは [ADR-009: Extension Authentication and Session Synchronization Strategy](./adr/009-extension-authentication-strategy.md) を参照。

---

## 11. リカバリーキット PNG カードデザイン仕様 (Recovery Kit Card)

### 11.1 ビジュアル・トーン & 親和性

- **Geist デザインシステムとの調和**: 1200×760px の高解像度横長カードキャンバス。温かみのあるオフホワイト背景（`#F8F9FA`）、白地カード枠（`#FFFFFF`、1128×688px、マージン 36px）、PoohMa Orange（`#EA580C`）のアクセントヘッダー帯（高さ 8px、外枠カードのクリッピングマスクにより角丸 24px に完全整合）、洗練された多層シャドウ風の枠線（`#E2E8F0`）、角丸（`radius: 24px`）を採用。
- **QR コード配置**: 復元コードを格納した 200×200px の QR コードを高コントラスト（濃色 `#0F172A`、背景 `#FFFFFF`）で描画し、右カラム（幅 340px、高さ 260px）の上品なカード枠内に配置。
- **復元コードのタイポグラフィ**: 等幅フォント（`'SF Mono', 'Courier New', Menlo, Consolas, monospace`、サイズ 28px、太字）により、前半ブロックと後半ブロックの 2 行に分割して中央左カラム（幅 680px、高さ 170px）内に配置し、視認性と手入力時の判読性を極大化。
- **愛着と洗練のアクセント**: ヘッダーのブランドロゴ（`LogoText` コンポーネントと色・フォント構成を一元化した `renderCanvasLogo` による描画、26px）・タイトル（24px）、家族名（18px、セミボールド）・発行者名の安全な幅制御（`fitCanvasText` による省略処理）、親しみやすい案内文（「万が一家族パスコードをお忘れの際、この復元コードを入力してマスターキーを救出します」）、およびフッター帯の安心メッセージを整然とレイアウト。
- **PNG tEXt チャンク埋め込み**: 人間用の視覚カードであると同時に、画像バイナリ内に `PoohMa-RecoveryCode` キーワードで復元コードを直接埋め込むことで、ファイル選択時のゼロレイテンシ解析と QR スキャン失敗耐性を両立。
