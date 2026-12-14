import { ensureOnboardingCompleted } from "./support/ensure-onboarding";
import { ensureFamilyAssigned, expect, test } from "./support/test-fixtures";

test.describe("認証済みルートのアクセス検証", () => {
  test("ログイン済み状態でアクセスでき、認証済みUI（ダッシュボードまたは家族管理）が完全に描画される", async ({
    page,
  }) => {
    await page.goto("/dashboard");

    // 家族所属時は /dashboard、未所属時は /family へルーティングされる
    await page.waitForURL(/.*(\/dashboard|\/family)/, { timeout: 20000 });
    await expect(page).toHaveURL(/.*(\/dashboard|\/family)/);

    // オンボーディングモーダルが表示された場合はスキップして完了済みにする
    await ensureOnboardingCompleted(page);

    // コンポーネントが描画され、メインコンテンツまたはヘッダーが表示されること
    const mainContent = page
      .locator(
        "main, h1, header, input[placeholder*='検索'], [data-testid='family-manager-section']",
      )
      .first();
    await expect(mainContent).toBeVisible({ timeout: 15000 });
  });

  test("ログイン済み状態で /login にアクセスした際、認証済み画面へ自動リダイレクトされる", async ({
    page,
  }) => {
    await page.goto("/login");

    // 認証済みガードにより /dashboard または /family へリダイレクトされること
    await page.waitForURL(/.*(\/dashboard|\/family)/, { timeout: 20000 });
    await expect(page).toHaveURL(/.*(\/dashboard|\/family)/);
  });

  test("画面遷移（/dashboard ⇄ 他画面）を繰り返しても React child エラーが発生せず正常に描画され続けること", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    // 1. まず /family にアクセスして家族所属状態を確認・準備（状態待機により5秒空振りを回避）
    await ensureFamilyAssigned(page, "E2Eテスト家族");

    // 2. /dashboard へアクセスして初期表示を確認
    await page.goto("/dashboard");
    await page.waitForURL(/.*\/dashboard/, { timeout: 15000 });
    await ensureOnboardingCompleted(page);

    // ダッシュボードと他画面の間でソフト遷移（SPAナビゲーション）および直接ナビゲーションを複数回往復
    const routesToVisit = ["/family", "/settings", "/family", "/settings"];

    for (const targetRoute of routesToVisit) {
      // 1. 他画面へ移動
      await page.goto(targetRoute);
      await page.waitForURL(new RegExp(`.*${targetRoute}`), { timeout: 15000 });
      await expect(page.locator("main")).toBeVisible({ timeout: 10000 });

      if (targetRoute === "/family") {
        const familyElement = page
          .getByRole("heading", { name: "家族管理" })
          .or(page.locator('[data-testid="family-manager-section"]'))
          .first();
        await expect(familyElement).toBeVisible({ timeout: 10000 });
      } else if (targetRoute === "/settings") {
        const settingsElement = page.locator("input#display-name-input");
        await expect(settingsElement).toBeVisible({ timeout: 10000 });
      }

      // 2. ヘッダーのロゴリンクをクリックして /dashboard へ SPA ソフト遷移
      const logoLink = page.locator('header a[href="/dashboard"]').first();
      await expect(logoLink).toBeVisible({ timeout: 10000 });
      await logoLink.click();

      await page.waitForURL(/.*\/dashboard/, { timeout: 15000 });

      // ダッシュボードの主要コンテンツ（検索バーまたはレコード一覧または空状態）が正常描画されていること
      const dashboardElement = page
        .locator(
          "input[placeholder*='検索'], [data-testid='record-count'], [data-tour='tag-cloud']",
        )
        .first();
      await expect(dashboardElement).toBeVisible({ timeout: 10000 });
    }

    // Minified React error #31 や Objects are not valid as a React child が発生していないことを保証
    const allErrors = [...pageErrors, ...consoleErrors];
    const reactChildErrors = allErrors.filter(
      (e) =>
        e.includes("Objects are not valid as a React child") ||
        e.includes("Minified React error #31"),
    );
    expect(reactChildErrors).toHaveLength(0);
  });

  test("アカウント登録フォーム（/records/new）で、ログインID・パスワードヒント・ラベルが縦配置で正しく描画・操作できること", async ({
    page,
  }) => {
    const passcode =
      process.env.E2E_FAMILY_PASSCODE || "PoohMa#Secure2026!Pass";

    // 先行テストに依存せず、家族所属状態を確定させてから /records/new へ遷移
    await ensureFamilyAssigned(page, "E2Eテスト家族", passcode);

    await page.goto("/records/new");
    await page.waitForURL(/.*\/records\/new/, { timeout: 20000 });

    const loginIdInput = page.locator("input#login-id-input-0");
    const unlockInput = page.locator('input[placeholder="パスコード"]');

    await expect(loginIdInput.or(unlockInput).first()).toBeVisible({
      timeout: 15000,
    });

    // アンロックプロンプトが表示されている場合はパスコードを入力して解除
    if (await unlockInput.isVisible()) {
      await unlockInput.fill(passcode);
      const unlockBtn = page.locator('button:has-text("ロック解除")');
      if (await unlockBtn.isVisible()) {
        await unlockBtn.click();
      } else {
        await page.keyboard.press("Enter");
      }
      await expect(unlockInput).not.toBeVisible({ timeout: 10000 });
    }

    // 1. 主要項目の入力欄が表示され、補助ラベル欄はデフォルトで折りたたまれていること
    const hintInput = page.locator("input#pw-hint-input-0");
    const labelInput = page.locator("input#label-input-0");

    await expect(loginIdInput).toBeVisible({ timeout: 10000 });
    await expect(hintInput).toBeVisible({ timeout: 10000 });
    await expect(labelInput).not.toBeVisible();

    // 2. パスワードヒント欄に placeholder がなく、説明文が常時表示されていること
    await expect(hintInput).not.toHaveAttribute("placeholder");
    const hintDescription = page.locator("#pw-hint-description-0");
    await expect(hintDescription).toBeVisible();
    await expect(hintDescription).toContainText(
      "パスワードを思い出すための手がかりを書いてください",
    );

    // 3. 入力操作ができること（ラベル欄はトグルボタンで開いて入力）
    await loginIdInput.fill("test-user@example.com");
    await hintInput.fill("秘密のヒントメモ");

    const labelToggleBtn = page.locator('button:has-text("ラベルを設定")');
    await expect(labelToggleBtn).toBeVisible();
    await expect(labelToggleBtn).toHaveAttribute("aria-expanded", "false");
    await labelToggleBtn.click();
    await expect(labelToggleBtn).toHaveAttribute("aria-expanded", "true");
    await expect(labelInput).toBeVisible({ timeout: 5000 });
    await labelInput.fill("メインアカウント");

    await expect(loginIdInput).toHaveValue("test-user@example.com");
    await expect(hintInput).toHaveValue("秘密のヒントメモ");
    await expect(labelInput).toHaveValue("メインアカウント");

    // 4. アカウント追加と削除ができること
    const addButton = page.locator('button:has-text("+ 追加する")');
    await addButton.click();

    const secondLoginId = page.locator("input#login-id-input-1");
    await expect(secondLoginId).toBeVisible({ timeout: 10000 });

    const deleteButton = page
      .locator('button[aria-label="このアカウント情報を削除"]')
      .last();
    await expect(deleteButton).toBeVisible();
    await deleteButton.click();

    await expect(secondLoginId).not.toBeVisible();
  });

  test("アカウント設定（/settings）のデフォルト共有設定を変更すると、新規レコード作成（/records/new）の初期所有設定に反映されること", async ({
    page,
  }) => {
    const passcode =
      process.env.E2E_FAMILY_PASSCODE || "PoohMa#Secure2026!Pass";

    await ensureFamilyAssigned(page, "E2Eテスト家族", passcode);

    // 1. /settings で初期値「自分のみ（個人用）」を確認し、「家族と共有」へ切り替え
    await page.goto("/settings");
    await page.waitForURL(/.*\/settings/, { timeout: 20000 });

    const settingsGroup = page.locator(
      '[aria-labelledby="default-owner-type-label"]',
    );
    await expect(settingsGroup).toBeVisible({ timeout: 15000 });

    const personalSettingBtn = settingsGroup.getByRole("radio", {
      name: "自分のみ（個人用）",
    });
    const familySettingBtn = settingsGroup.getByRole("radio", {
      name: "家族と共有",
    });

    await expect(personalSettingBtn).toHaveAttribute("data-state", "on", {
      timeout: 10000,
    });

    await familySettingBtn.click();
    try {
      await expect(
        page.getByText("デフォルト共有設定を更新しました"),
      ).toBeVisible({ timeout: 10000 });
      await expect(familySettingBtn).toHaveAttribute("data-state", "on");

      // リロード後も永続化されていること
      await page.reload();
      await expect(familySettingBtn).toHaveAttribute("data-state", "on", {
        timeout: 15000,
      });

      // 2. /records/new を開くと所有設定が「家族と共有」で初期選択されていること
      await page.goto("/records/new");
      await page.waitForURL(/.*\/records\/new/, { timeout: 20000 });

      const unlockInput = page.locator('input[placeholder="パスコード"]');
      const recordOwnerGroup = page.locator(
        '[aria-labelledby="owner-type-label"]',
      );
      await expect(recordOwnerGroup.or(unlockInput).first()).toBeVisible({
        timeout: 15000,
      });

      if (await unlockInput.isVisible()) {
        await unlockInput.fill(passcode);
        const unlockBtn = page.locator('button:has-text("ロック解除")');
        if (await unlockBtn.isVisible()) {
          await unlockBtn.click();
        } else {
          await page.keyboard.press("Enter");
        }
        await expect(unlockInput).not.toBeVisible({ timeout: 10000 });
      }

      await expect(recordOwnerGroup).toBeVisible({ timeout: 10000 });
      await expect(
        recordOwnerGroup.getByRole("radio", { name: "家族と共有" }),
      ).toHaveAttribute("data-state", "on", { timeout: 10000 });
    } finally {
      // 3. 途中失敗時も他テストへ影響を与えないよう設定を「自分のみ（個人用）」へ戻し保存完了まで待機
      await page.goto("/settings");
      await page.waitForURL(/.*\/settings/, { timeout: 20000 });
      const resetPersonalBtn = page
        .locator('[aria-labelledby="default-owner-type-label"]')
        .getByRole("radio", { name: "自分のみ（個人用）" });
      await expect(resetPersonalBtn).toBeVisible({ timeout: 15000 });
      if ((await resetPersonalBtn.getAttribute("data-state")) !== "on") {
        await resetPersonalBtn.click();
        await expect(
          page.getByText("デフォルト共有設定を更新しました"),
        ).toBeVisible({ timeout: 10000 });
        await expect(resetPersonalBtn).toBeEnabled({ timeout: 10000 });
        await expect(resetPersonalBtn).toHaveAttribute("data-state", "on", {
          timeout: 10000,
        });
      }
    }
  });
});
