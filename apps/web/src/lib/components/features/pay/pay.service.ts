import type { InvoiceStatus } from '$lib/types';
import { sampleClaimSecret } from '$lib/fixtures/sample';
import { useLive } from '$lib/stellar/liveFlag';
import {
  getInvoice,
  getInvoiceIdByMuxed,
  releaseWithSecretOnChain,
  claimReleaserOnChain,
  getFreelancerAddress
} from '$lib/stellar/amanaClient';
import { mapContractInvoice, fromContractAmount } from '$lib/stellar/mapInvoice';

import {
  createWalletClient,
  createPublicClient,
  custom,
  http,
  formatUnits,
  type Address
} from 'viem';
import { baseSepolia } from 'viem/chains';
import { USDC_TESTNET, CHAIN_ID_TESTNET, type EvmSourceChain } from '@amana/cctp-helpers';
import { submitCctpBurn } from '$lib/cctp/livePay';
import { toContractAmount } from '$lib/stellar/mapInvoice';

export interface PublicInvoice {
  id: string;
  muxedId: string;
  amount: number;
  amount7: string;
  /** 0–100. Needed for the release confirmation ("X liquid · Y to savings"). */
  saveRatio: number;
  status: InvoiceStatus;
  freelancerName: string;
  description?: string;
  /** ISO. Used to estimate yield at release. */
  fundedAt?: string;
}

/** Dev-only switches: ?mock=slow | error | invalid | paid | wrong-network | low-balance | pay-error | secret-error | unpaid */
export type PayMock =
  | 'slow'
  | 'error'
  | 'invalid'
  | 'paid'
  | 'wrong-network'
  | 'low-balance'
  | 'pay-error'
  | 'secret-error'
  | 'unpaid'
  | undefined;


export type CctpTransferStatus =
  | 'pending'
  | 'attested'
  | 'forwarded'
  | 'claimed'
  | 'failed';

export type SettlementStepId =
  | 'sent'
  | 'attesting'
  | 'forwarding'
  | 'secured';

export interface CctpStatusResponse {
  muxedId: string;
  transfer: {
    id: string;
    status: CctpTransferStatus;
    burnTx: string | null;
    forwardTx: string | null;
    onDepositTx: string | null;
    attempts: number;
    lastError: string | null;
    updatedAt: string | null;
    createdAt: string | null;
  } | null;
  invoice: {
    id: string;
    status: InvoiceStatus;
    amount: string | null;
    fundedAt: string | null;
    releasedAt: string | null;
  } | null;
}

const TRACK_KEY = (muxedId: string) => `amana:pay:${muxedId}`;

export function savePaymentTrack(muxedId: string, burnTx: string) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      TRACK_KEY(muxedId),
      JSON.stringify({ burnTx, startedAt: Date.now() })
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function loadPaymentTrack(
  muxedId: string
): { burnTx: string; startedAt: number } | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TRACK_KEY(muxedId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { burnTx?: string; startedAt?: number };
    if (!parsed?.burnTx) return null;
    return { burnTx: parsed.burnTx, startedAt: parsed.startedAt ?? Date.now() };
  } catch {
    return null;
  }
}

export function clearPaymentTrack(muxedId: string) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(TRACK_KEY(muxedId));
  } catch {
    /* ignore */
  }
}

export async function fetchCctpStatus(muxedId: string): Promise<CctpStatusResponse> {
  const res = await fetch(`/api/cctp/status/${encodeURIComponent(muxedId)}`);
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`status ${res.status}: ${t.slice(0, 200)}`);
  }
  return (await res.json()) as CctpStatusResponse;
}

/** Map claimer + invoice → UI step index 0..3 and labels */
export function settlementFromStatus(data: CctpStatusResponse): {
  activeStep: SettlementStepId;
  canRelease: boolean;
  failed: boolean;
  lastError: string | null;
  invoiceStatus: InvoiceStatus | null;
} {
  const inv = data.invoice?.status ?? null;
  const t = data.transfer?.status;

  if (inv === 'Released') {
    return {
      activeStep: 'secured',
      canRelease: false,
      failed: false,
      lastError: null,
      invoiceStatus: inv,
    };
  }
  if (inv === 'Funded' || t === 'claimed') {
    return {
      activeStep: 'secured',
      canRelease: inv === 'Funded' || inv === null, // null: indexer lag; still allow if claimed
      failed: false,
      lastError: null,
      invoiceStatus: inv,
    };
  }
  if (t === 'failed') {
    return {
      activeStep: 'attesting',
      canRelease: false,
      failed: true,
      lastError: data.transfer?.lastError ?? 'Settlement failed',
      invoiceStatus: inv,
    };
  }
  if (t === 'forwarded') {
    return {
      activeStep: 'forwarding',
      canRelease: false,
      failed: false,
      lastError: null,
      invoiceStatus: inv,
    };
  }
  if (t === 'attested') {
    return {
      activeStep: 'attesting',
      canRelease: false,
      failed: false,
      lastError: null,
      invoiceStatus: inv,
    };
  }
  // pending or no transfer yet (but we know burn happened)
  return {
    activeStep: 'sent',
    canRelease: false,
    failed: false,
    lastError: null,
    invoiceStatus: inv,
  };
}

export type InvoiceResult = { kind: 'ok'; invoice: PublicInvoice } | { kind: 'not-found' };
export class InvalidSecretError extends Error { }

export const NETWORK_LABELS: Record<string, string> = {
  base: 'Base',
  arbitrum: 'Arbitrum',
  ethereum: 'Ethereum'
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Normalize bindings InvoiceStatus → frontend string status */
function normalizeStatus(raw: unknown): InvoiceStatus {
  if (raw && typeof raw === 'object' && raw !== null && 'tag' in raw) {
    return (raw as { tag: InvoiceStatus }).tag;
  }
  if (typeof raw === 'number') {
    return (['Created', 'Funded', 'Released', 'Cancelled'] as const)[raw] ?? 'Created';
  }
  if (typeof raw === 'string' && (['Created', 'Funded', 'Released', 'Cancelled'] as const).includes(raw as InvoiceStatus)) {
    return raw as InvoiceStatus;
  }
  return 'Created';
}

function toPublicInvoice(
  raw: Awaited<ReturnType<typeof getInvoice>>,
  idFallback: string
): PublicInvoice {
  const mapped = mapContractInvoice(raw);

  // Bindings field is muxed_id (snake_case), not muxedId
  const muxed =
    (raw as { muxed_id?: bigint | number | string }).muxed_id ?? idFallback;

  const amountRaw = (raw as { amount?: bigint | number | string }).amount;
  const amount7 =
    typeof amountRaw === 'bigint'
      ? amountRaw.toString()
      : typeof amountRaw === 'number' || typeof amountRaw === 'string'
        ? String(amountRaw)
        : String(Math.round(mapped.amount * 10_000_000));

  return {
    id: mapped.id || idFallback,
    muxedId: String(muxed),
    amount: mapped.amount,
    amount7,
    saveRatio: mapped.saveRatio,
    status: normalizeStatus((raw as { status?: unknown }).status) || mapped.status,
    freelancerName:
      typeof (raw as { freelancer?: string }).freelancer === 'string'
        ? `${(raw as { freelancer: string }).freelancer.slice(0, 4)}…${(raw as { freelancer: string }).freelancer.slice(-4)}`
        : 'Freelancer',
    description: mapped.description,
    fundedAt: mapped.fundedAt
  };
}

/**
 * Resolve public invoice for /pay/[id].
 * `id` may be invoice id or muxed_id (payment links use muxed_id).
 */
export async function fetchPublicInvoice(
  id: string,
  mock: PayMock,
  intent: 'pay' | 'release'
): Promise<InvoiceResult> {
  if (!useLive() || mock) {
    await wait(mock === 'slow' ? 4000 : 700);
    if (mock === 'error') throw new Error('Invoice could not be loaded');
    if (mock === 'invalid') return { kind: 'not-found' };
    let status: InvoiceStatus = intent === 'release' ? 'Funded' : 'Created';
    if (mock === 'paid') status = intent === 'release' ? 'Released' : 'Funded';
    if (mock === 'unpaid' && intent === 'release') status = 'Created';
    return {
      kind: 'ok',
      invoice: {
        id,
        amount: 1000,
        muxedId: id,
        amount7: String(Math.round(10 * 10_000_000)), // match your mock amount
        saveRatio: 20,
        status,
        freelancerName: 'Adaeze Okafor',
        description: 'Brand identity — milestone 2',
        fundedAt: status === 'Created' ? undefined : new Date(Date.now() - 30 * 86_400_000).toISOString()
      }
    };
  }

  try {
    const numeric = Number(id);
    if (!Number.isFinite(numeric) || numeric <= 0) return { kind: 'not-found' };

    // Try as invoice id first
    try {
      const raw = await getInvoice(numeric);
      return { kind: 'ok', invoice: toPublicInvoice(raw, id) };
    } catch {
      // Fall through — might be muxed_id
    }

    const invoiceId = await getInvoiceIdByMuxed(numeric);
    if (invoiceId == null) return { kind: 'not-found' };

    const raw = await getInvoice(invoiceId);
    return { kind: 'ok', invoice: toPublicInvoice(raw, String(invoiceId)) };
  } catch {
    return { kind: 'not-found' };
  }
}

const ERC20_BALANCE_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }]
  }
] as const;

function chainFromNetwork(network: string): EvmSourceChain {
  if (network === 'arbitrum' || network === 'ethereum' || network === 'op') return network;
  return 'base';
}

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
  isPhantom?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  providers?: EthereumProvider[];
};

function listProviders(): EthereumProvider[] {
  if (typeof window === 'undefined') return [];
  const eth = (window as unknown as { ethereum?: EthereumProvider }).ethereum;
  if (!eth) return [];
  if (Array.isArray(eth.providers) && eth.providers.length > 0) {
    return [...eth.providers];
  }
  return [eth];
}

function providerLabel(p: EthereumProvider): string {
  if (p.isMetaMask && !p.isPhantom) return 'MetaMask';
  if (p.isPhantom) return 'Phantom';
  if (p.isCoinbaseWallet) return 'Coinbase';
  if (p.isBraveWallet) return 'Brave';
  return 'unknown';
}

/** Prefer MetaMask, then others; Phantom last (flaky EVM). */
function rankProviders(list: EthereumProvider[]): EthereumProvider[] {
  return [...list].sort((a, b) => {
    const score = (p: EthereumProvider) => {
      if (p.isMetaMask && !p.isPhantom) return 0;
      if (p.isCoinbaseWallet) return 1;
      if (p.isBraveWallet) return 2;
      if (p.isPhantom) return 9;
      return 5;
    };
    return score(a) - score(b);
  });
}

export async function connectWallet(): Promise<{ address: string }> {
  const providers = rankProviders(listProviders());
  if (providers.length === 0) {
    throw new Error(
      'No EVM wallet found. Install MetaMask, unlock it, and refresh this page.'
    );
  }

  console.info(
    '[pay] wallet providers',
    providers.map((p) => providerLabel(p))
  );

  const errors: string[] = [];

  for (const provider of providers) {
    const label = providerLabel(provider);
    try {
      const accounts = (await provider.request({
        method: 'eth_requestAccounts',
      })) as string[];
      const address = accounts?.[0];
      if (!address) {
        errors.push(`${label}: no account`);
        continue;
      }
      console.info('[pay] connected via', label, address);
      // Optional: pin this provider for later viem calls
      (window as any).__amanaEthereum = provider;
      return { address };
    } catch (e: any) {
      const code = e?.code;
      const msg = String(e?.message ?? e);
      if (code === 4001 || /reject|denied|user rejected/i.test(msg)) {
        throw new Error('Connection rejected in wallet');
      }
      console.warn('[pay] provider failed', label, e);
      errors.push(`${label}: ${msg.slice(0, 80)}`);
    }
  }

  throw new Error(
    `No wallet could connect (${errors.join(' | ')}). ` +
      'Disable Phantom (or other non-MetaMask extensions) for this site, unlock MetaMask, then retry.'
  );
}

export async function readWallet(
  address: string,
  network: string,
  mock: PayMock
): Promise<{ onNetwork: boolean; balance: number }> {
  if (mock === 'wrong-network') return { onNetwork: false, balance: 2500 };
  if (mock === 'low-balance') return { onNetwork: true, balance: 0.01 };

  const ethereum =
    (typeof window !== 'undefined' &&
      ((window as any).__amanaEthereum ?? (window as any).ethereum)) ||
    null;
  if (!ethereum) return { onNetwork: false, balance: 0 };

  const chain = chainFromNetwork(network);
  const expectedChainId = CHAIN_ID_TESTNET[chain]; // Base Sepolia = 84532

  // Read chain id from the wallet (current network in MetaMask)
  let current: number;
  try {
    const hex = (await ethereum.request({ method: 'eth_chainId' })) as string;
    current = Number.parseInt(hex, 16);
  } catch {
    return { onNetwork: false, balance: 0 };
  }

  const onNetwork = current === expectedChainId;

  // Do NOT call Base Sepolia USDC while on mainnet / another chain — returns 0x
  if (!onNetwork) {
    return { onNetwork: false, balance: 0 };
  }

  // Prefer HTTP RPC so reads don't depend on flaky wallet RPC routing
  const rpc =
    (typeof import.meta !== 'undefined' &&
      (import.meta as any).env?.PUBLIC_BASE_SEPOLIA_RPC) ||
    'https://sepolia.base.org';

  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(rpc),
  });

  try {
    const bal = await publicClient.readContract({
      address: USDC_TESTNET[chain] as Address,
      abi: ERC20_BALANCE_ABI,
      functionName: 'balanceOf',
      args: [address as Address],
    });
    return { onNetwork: true, balance: Number(formatUnits(bal, 6)) };
  } catch (e) {
    console.warn('[pay] balanceOf failed', e);
    // Connected + on network; balance unknown — don't fail connect
    return { onNetwork: true, balance: 0 };
  }
}

export async function switchWalletNetwork(): Promise<void> {
  const ethereum = (window as any).ethereum;
  if (!ethereum) throw new Error('No wallet');
  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x14a34' }] // Base Sepolia 84532
    });
  } catch (e: any) {
    if (e?.code === 4902) {
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: '0x14a34',
            chainName: 'Base Sepolia',
            nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
            rpcUrls: ['https://sepolia.base.org'],
            blockExplorerUrls: ['https://sepolia.basescan.org']
          }
        ]
      });
    } else {
      throw e;
    }
  }
}

/** Live CCTP burn. Returns burn tx hash for claimer registration. */
export async function sendPayment(
  invoice: PublicInvoice,
  network: string,
  mock: PayMock
): Promise<{ burnTx?: string; mode: 'live' | 'simulate' }> {
  if (mock === 'pay-error') throw new Error('Payment rejected');

  // Simulate path (button or ?mock) — no EVM burn
  if (mock || !useLive()) {
    return { mode: 'simulate' };
  }

  const amount7 = BigInt(invoice.amount7);
  const { burnTx } = await submitCctpBurn({
    amountStellar7: amount7,
    chain: chainFromNetwork(network)
  });
  return { burnTx, mode: 'live' };
}

/**
 * After sendPayment:
 * - simulate → transfer USDC + on_deposit via /api/on-deposit
 * - live → register pending with relayer (B4); optional short poll / force later
 */
export async function confirmPayment(
  invoice: PublicInvoice,
  sendResult: { burnTx?: string; mode: 'live' | 'simulate' }
): Promise<void> {
  if (sendResult.mode === 'simulate' || !sendResult.burnTx) {
    const res = await fetch('/api/on-deposit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        muxedId: invoice.muxedId,
        amount7: invoice.amount7,
        skipTransfer: false,
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`on_deposit failed: ${t}`);
    }
    return;
  }

  // Live: register with claimer, persist track marker, return immediately
  const res = await fetch('/api/cctp/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      muxedId: invoice.muxedId,
      amountStellar: invoice.amount7,
      amountEvm: (BigInt(invoice.amount7) / 10n).toString(),
      sourceChain: 'base',
      sourceDomain: 6,
      burnTx: sendResult.burnTx,
    }),
  }).catch((e) => {
    console.warn('claimer register failed', e);
    return null;
  });

  if (res && !res.ok) {
    const t = await res.text().catch(() => '');
    console.warn('claimer register non-OK', res.status, t);
  }

  savePaymentTrack(invoice.muxedId, sendResult.burnTx);
  // Settlement continues in background; UI polls /api/cctp/status
}

export async function claimWithPasskey(): Promise<void> {
  // Used by UI before releaseFunds({ method: 'passkey' }); real auth is inside claimReleaserOnChain
  await getFreelancerAddress({ prompt: true });
}

export async function releaseFunds(
  id: string,
  how: { method: 'passkey' } | { method: 'secret'; secret: string },
  mock: PayMock
): Promise<void> {
  if (!useLive() || mock) {
    await wait(1100);
    if (
      how.method === 'secret' &&
      (mock === 'secret-error' || how.secret.trim() !== sampleClaimSecret)
    ) {
      throw new InvalidSecretError();
    }
    return;
  }

  // Prefer invoice id from chain if URL was muxed-only
  let invoiceId = Number(id);
  if (!Number.isFinite(invoiceId) || invoiceId <= 0) {
    throw new Error('Invalid invoice id');
  }

  // Resolve muxed → invoice if needed (safe when equal in v1)
  try {
    const byMuxed = await getInvoiceIdByMuxed(invoiceId);
    if (byMuxed != null) invoiceId = Number(byMuxed);
  } catch {
    /* keep numeric id */
  }

  if (how.method === 'secret') {
    const secret = how.secret.trim();
    if (!secret) throw new InvalidSecretError();
    try {
      await releaseWithSecretOnChain(invoiceId, secret);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Only treat true secret failures as InvalidSecretError
      if (
        /mismatch|secret|ClaimSecret|invalid/i.test(msg) ||
        msg.includes('9') ||
        msg.includes('8')
      ) {
        throw new InvalidSecretError();
      }
      throw e; // surface fee/auth/balance errors
    }
    return;
  }

  const client = await getFreelancerAddress({ prompt: true });
  await claimReleaserOnChain(invoiceId, client);
}