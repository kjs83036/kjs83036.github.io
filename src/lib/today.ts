/** 한국 시간 기준 오늘(YYYY-MM-DD). BUILD_DATE 는 예약 발행을 시험할 때만 쓴다. */
export function today(): string {
  const override = process.env.BUILD_DATE;
  if (override) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(override)) throw new Error(`BUILD_DATE 형식 오류: ${override}`);
    return override;
  }
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
