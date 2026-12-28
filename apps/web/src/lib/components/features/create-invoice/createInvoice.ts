import { useLive } from '$lib/stellar/liveFlag';
import { createInvoiceOnChain, getFreelancerAddress } from '$lib/stellar/amanaClient';
import { toContractAmount, toSaveBps } from '$lib/stellar/mapInvoice';
import { routes } from '$lib/config/navigation';
import { sampleClaimSecret } from '$lib/fixtures/sample';
import { Buffer } from 'buffer';
import { indexer } from '$lib/indexer/client';

export interface MilestoneDraft {
  title: string;
  description: string;
}

export interface InvoiceDraft {
  amount: string;
  saveRatio: number;
  description: string;
  clientNote: string;
  milestones: MilestoneDraft[];
  autoReleaseEnabled: boolean;
  reviewWindowHours: string; // was number — Input binds strings
  autoReleaseMaxUsd: string; // Human USDC; empty = no cap
}

export interface CreatedInvoice {
  id: string;
  amount: number;
  saveRatio: number;
  description?: string;
  clientNote?: string;
  payLink: string;
  claimSecret: string;
  autoReleaseEnabled: boolean;
}

export const DESCRIPTION_MAX = 80;
export const DEFAULT_SAVE_RATIO = 20;
export const emptyDraft = (): InvoiceDraft => ({
  amount: '',
  saveRatio: DEFAULT_SAVE_RATIO,
  description: '',
  clientNote: '',
  milestones: [],
  autoReleaseEnabled: false,
  reviewWindowHours: '24',
  autoReleaseMaxUsd: '',
});
export const parseAmount = (s: string) => Number(s.replace(/,/g, '')) || 0;

export function splitAmounts(amount: number, pct: number) {
  const savings = Math.round(amount * pct) / 100;
  return { savings, liquid: Math.round((amount - savings) * 100) / 100 };
}

async function storeClaimSecretWithRetry(id: string, secretHex: string) {
  let lastErr: unknown;
  for (let i = 0; i < 4; i++) {
    try {
      return await indexer.storeClaimSecret(id, secretHex);
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastErr;
}

export async function createInvoice(
  draft: InvoiceDraft,
  simulate?: string | null
): Promise<CreatedInvoice> {
  if (!useLive() || simulate) {
    await new Promise((r) => setTimeout(r, 1200));
    if (simulate === 'error') throw new Error('Could not create the invoice');
    const id = 'INV-1043';
    return {
      id,
      amount: parseAmount(draft.amount),
      saveRatio: draft.saveRatio,
      description: draft.description.trim() || undefined,
      clientNote: draft.clientNote.trim() || undefined,
      payLink: `https://amana.app${routes.pay(id)}`,
      autoReleaseEnabled: draft.autoReleaseEnabled,
      claimSecret: sampleClaimSecret
    };
  }

  const amountHuman = parseAmount(draft.amount);
  if (!(amountHuman > 0)) {
    throw new Error('Enter an amount greater than zero.');
  }

  // Must be signed-in Passkey smart account
  const freelancer = await getFreelancerAddress();
  console.info('[createInvoice] freelancer', freelancer);

  // Approach B: secret lives in the browser
  const claimSecret = crypto.getRandomValues(new Uint8Array(32));

  try {
    const result = await createInvoiceOnChain({
      freelancer,
      amount: toContractAmount(amountHuman),
      saveBps: toSaveBps(draft.saveRatio),
      description: draft.description.trim() || 'Invoice',
      client: null,
      claimSecret
    });

    const secretHex = Buffer.from(result.claimSecret).toString('hex');
    const id = String(result.invoiceId);

    // 1) Policy (enables auto-release flags on invoice row)
    if (draft.autoReleaseEnabled) {
      try {
        await indexer.setInvoicePolicy(id, {
          autoReleaseEnabled: true,
          reviewWindowHours: Math.max(
            1,
            Math.min(168, Number(draft.reviewWindowHours) || 24)
          ),
          autoReleaseMaxUsd: draft.autoReleaseMaxUsd.trim()
            ? parseAmount(draft.autoReleaseMaxUsd)
            : null,
          autoReleaseConfidenceMin: 0.85,
        });
      } catch (e) {
        console.error('[createInvoice] setInvoicePolicy failed', e);
        // invoice still exists on-chain; surface soft warning in UI if you want
      }

      // 2) Encrypted custody — only when opted in
      try {
        await storeClaimSecretWithRetry(id, secretHex);
      } catch (e) {
        console.error('[createInvoice] storeClaimSecret failed', e);
        // Do not throw away the invoice; user still has secretHex in UI for manual release
      }
    }

    // 3) Milestones (C3)
    if (draft.milestones?.length) {
      try {
        await indexer.setMilestones(
          id,
          draft.milestones
            .filter((m) => m.title.trim())
            .map((m, i) => ({
              title: m.title.trim(),
              description: m.description.trim() || undefined,
              sortOrder: i,
            }))
        );
      } catch (e) {
        console.error('[createInvoice] setMilestones failed', e);
      }
    }

    return {
      id,
      amount: amountHuman,
      saveRatio: draft.saveRatio,
      description: draft.description.trim() || undefined,
      clientNote: draft.clientNote.trim() || undefined,
      autoReleaseEnabled: draft.autoReleaseEnabled,
      payLink: `${typeof window !== 'undefined' ? window.location.origin : ''}${routes.pay(String(result.muxedId))}`,
      claimSecret: secretHex, // still show once to user for manual path
    };
  } catch (e) {
    console.error('[createInvoice] failed', e);
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(msg || 'We could not create this invoice on-chain.');
  }
}