import { internalMutation, internalQuery } from "./_generated/server";

/**
 * Step 1 / Step 2: users テーブルの defaultOwnerType 設定状況を照会する一時クエリ
 * （PII を含まない件数サマリーのみを返却。ワンショット移行完了後に削除）
 */
export const inspectUsersDefaultOwnerType = internalQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    let missingCount = 0;
    let userCount = 0;
    let familyCount = 0;

    for (const user of users) {
      if (user.defaultOwnerType === undefined) {
        missingCount++;
      } else if (user.defaultOwnerType === "user") {
        userCount++;
      } else if (user.defaultOwnerType === "family") {
        familyCount++;
      }
    }

    return {
      totalCount: users.length,
      missingCount,
      userCount,
      familyCount,
    };
  },
});

/**
 * Step 3 / Step 7 / Step 11: defaultOwnerType 未設定の既存 users に "user" を冪等バックフィルする一時ミューテーション
 * （updatedAt を含む他フィールドは一切変更しない。ワンショット移行完了後に削除）
 */
export const backfillUsersDefaultOwnerType = internalMutation({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    let updatedCount = 0;
    let skippedCount = 0;

    for (const user of users) {
      if (user.defaultOwnerType === undefined) {
        await ctx.db.patch(user._id, {
          defaultOwnerType: "user",
        });
        updatedCount++;
      } else {
        skippedCount++;
      }
    }

    return {
      totalCount: users.length,
      updatedCount,
      skippedCount,
    };
  },
});
