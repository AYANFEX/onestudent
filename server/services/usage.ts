import { Env } from '../types';

export function getUtcToday(): string {
  const now = new Date();
  return now.toISOString().split('T')[0];
}

export async function checkAndIncrementAiUsage(
  env: Env,
  userId: string
): Promise<{ allowed: boolean; count: number; limit: number; resetAt: string }> {
  const day = getUtcToday();
  const limit = parseInt(env.AI_DAILY_LIMIT || '40', 10);

  // Check current usage
  const row = await env.DB.prepare(
    `SELECT count FROM ai_usage WHERE user_id = ? AND day = ?`
  )
    .bind(userId, day)
    .first<{ count: number }>();

  const currentCount = row ? row.count : 0;

  if (currentCount >= limit) {
    const tomorrow = new Date();
    tomorrow.setUTCHours(24, 0, 0, 0);
    return {
      allowed: false,
      count: currentCount,
      limit,
      resetAt: tomorrow.toISOString(),
    };
  }

  // Increment usage
  await env.DB.prepare(
    `INSERT INTO ai_usage (user_id, day, count, input_chars, output_chars)
     VALUES (?, ?, 1, 0, 0)
     ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1`
  )
    .bind(userId, day)
    .run();

  const tomorrow = new Date();
  tomorrow.setUTCHours(24, 0, 0, 0);

  return {
    allowed: true,
    count: currentCount + 1,
    limit,
    resetAt: tomorrow.toISOString(),
  };
}

export async function recordAiUsageChars(
  env: Env,
  userId: string,
  inputChars: number,
  outputChars: number
): Promise<void> {
  const day = getUtcToday();
  await env.DB.prepare(
    `UPDATE ai_usage 
     SET input_chars = input_chars + ?, output_chars = output_chars + ?
     WHERE user_id = ? AND day = ?`
  )
    .bind(inputChars, outputChars, userId, day)
    .run();
}
