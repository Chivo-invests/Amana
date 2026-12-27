import { env } from '$env/dynamic/public';

/** Mirrors DEMO_APY_BPS in contracts/amana-core. Set PUBLIC_DEMO_APY_BPS=0 for a 1:1 adapter. */
const configured = Number(env.PUBLIC_DEMO_APY_BPS ?? 500);
export const DEMO_APY_BPS = Number.isFinite(configured) && configured > 0 ? configured : 0;
export const DEMO_APY_LABEL = `Demo APY ~${DEMO_APY_BPS / 100}%`;

const SECONDS_PER_YEAR = 31_536_000;

/** Estimated simple interest since `since`, floored to 7 decimals like the contract. */
export function estimateYield(amount: number, since: string | undefined, now = Date.now()): number {
  if (!since || !(amount > 0)) return 0;
  const elapsed = Math.floor((now - new Date(since).getTime()) / 1000);
  if (!(elapsed > 0)) return 0;
  const raw = (amount * DEMO_APY_BPS * elapsed) / (10_000 * SECONDS_PER_YEAR);
  return Math.floor(raw * 1e7) / 1e7;
}
