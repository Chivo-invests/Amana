import { sampleBalances } from '$lib/fixtures/sample';
import { useLive } from '$lib/stellar/liveFlag';
import {
  getFreelancerAddress,
  getSavings,
  getYieldBalance,
  withdrawSavingsOnChain
} from '$lib/stellar/amanaClient';
import { fromContractAmount, toContractAmount } from '$lib/stellar/mapInvoice';
import { indexer } from '$lib/indexer/client';

export type MovementKind = 'autosave' | 'withdrawal' | 'yield';

export interface SavingsMovement {
  id: string;
  kind: MovementKind;
  /** USDC. Positive = money in, negative = money out. Yield uses 4 decimals (D5). */
  amount: number;
  at: string; // ISO
  /** Set for auto-save movements. */
  invoiceId?: string;
}

export interface SavingsSummary {
  /** USDC the freelancer can withdraw today. */
  principal: number;
  /** Accrued yield, 4dp. */
  yield: number;
  lifetimeYield: number;
}

export interface SavingsData { summary: SavingsSummary; movements: SavingsMovement[]; }

/** Dev-only switches so every state can be checked: /savings?mock=empty | error | slow */
export type MockMode = 'empty' | 'error' | 'slow' | 'withdraw-error' | undefined;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Accrued yield on the savings position (underlying value minus principal). 0 if it can't be read. */
export async function getAccruedSavingsYield(freelancer: string, principal: number): Promise<number> {
  if (!(principal > 0)) return 0;
  try {
    const value = fromContractAmount(await getYieldBalance(freelancer));
    return Math.max(0, value - principal);
  } catch {
    return 0;
  }
}

export async function fetchSavings(mock?: MockMode): Promise<SavingsData> {
  if (!useLive() || mock) {
    await wait(mock === 'slow' ? 4000 : 700);
    if (mock === 'error') throw new Error('Savings could not be loaded');
    if (mock === 'empty') {
      return { summary: { principal: 0, yield: 0, lifetimeYield: 0 }, movements: [] };
    }
    return {
      summary: {
        principal: sampleBalances.savings,
        yield: sampleBalances.savingsYield,
        lifetimeYield: sampleBalances.lifetimeYield
      },
      movements: [ /* samples */ ]
    };
  }

  /* const freelancer = await getFreelancerAddress();
  const bal = await getSavings(freelancer);
  const principal =
    bal?.principal != null ? fromContractAmount(bal.principal) : 0;

  return {
    summary: { principal, yield: 0, lifetimeYield: 0 },
    movements: []
  }; */

  const freelancer = await getFreelancerAddress();
  // History from indexer; principal can prefer on-chain for accuracy
  const data = await indexer.savings(freelancer);

  try {
    const bal = await getSavings(freelancer);
    if (bal?.principal != null) {
      data.summary.principal = fromContractAmount(bal.principal);
    }
  } catch {
    /* use indexed principal */
    
  }

  data.summary.yield = await getAccruedSavingsYield(freelancer, data.summary.principal);

  return data;
}

export async function submitWithdrawal(amount: number, mock?: MockMode): Promise<void> {
  if (!useLive() || mock) {
    await wait(800);
    if (mock === 'withdraw-error') throw new Error('Withdrawal rejected');
    return;
  }

  const freelancer = await getFreelancerAddress({ prompt: true });
  await withdrawSavingsOnChain(freelancer, toContractAmount(amount));
}

/** After a live withdraw, wait until on-chain principal reflects the debit (or timeout). */
export async function settleWithdrawal(previousPrincipal?: number): Promise<void> {
  if (!useLive()) {
    await wait(2200);
    return;
  }

  const freelancer = await getFreelancerAddress();
  for (let i = 0; i < 15; i++) {
    await wait(1500);
    try {
      const bal = await getSavings(freelancer);
      const principal =
        bal?.principal != null ? fromContractAmount(bal.principal) : 0;
      // Accrued yield is added during a withdrawal, so look for any change, not an exact figure.
      if (previousPrincipal == null || Math.abs(principal - previousPrincipal) > 1e-7) {
        return;
      }
    } catch {
      /* keep polling */
    }
  }
  // Don't throw — indexer/UI can still refresh; chain may have committed
}
