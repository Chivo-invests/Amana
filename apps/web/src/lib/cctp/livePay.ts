import { StrKey } from '@stellar/stellar-sdk';
import {
  buildPaymentIntent,
  type EvmSourceChain,
  STELLAR_CCTP_FORWARDER_TESTNET,
  ERC20_APPROVE_ABI,
  DEPOSIT_FOR_BURN_WITH_HOOK_ABI
} from '@amana/cctp-helpers';
import {
  createWalletClient,
  createPublicClient,
  custom,
  http,
  type Hex,
  type Address,
  formatEther
} from 'viem';
import { baseSepolia } from 'viem/chains';
import { env } from '$env/dynamic/public';

const CORE_ID = env.PUBLIC_AMANA_CORE_ID as string;
const FORWARDER =
  (env.PUBLIC_CCTP_FORWARDER as string) || STELLAR_CCTP_FORWARDER_TESTNET;

/** Prefer a reliable public RPC; fall back to chain default */
const BASE_SEPOLIA_RPC =
  (env.PUBLIC_BASE_SEPOLIA_RPC as string) || 'https://sepolia.base.org';

function forwarderRaw32(): Uint8Array {
  return StrKey.decodeContract(FORWARDER);
}

export function buildIntent(opts: {
  amountStellar7: bigint;
  chain?: EvmSourceChain;
}) {
  if (!CORE_ID || !CORE_ID.startsWith('C')) {
    throw new Error(
      'PUBLIC_AMANA_CORE_ID is missing or invalid. Set it in apps/web/.env'
    );
  }
  return buildPaymentIntent({
    chain: opts.chain ?? 'base',
    amountStellar7: opts.amountStellar7,
    amanaCoreId: CORE_ID,
    forwarderRaw32: forwarderRaw32()
  });
}

/** Submit approve + depositForBurnWithHook via injected wallet (MetaMask, etc.) */
export async function submitCctpBurn(opts: {
  amountStellar7: bigint;
  chain?: EvmSourceChain;
}): Promise<{ approveTx: Hex; burnTx: Hex; intent: ReturnType<typeof buildIntent> }> {
  if (typeof window === 'undefined') {
    throw new Error('Wallet only works in the browser');
  }

  // Same provider PayStore connected with (MetaMask), not a random injector
  const ethereum =
    (window as any).__amanaEthereum ?? (window as any).ethereum;
  if (!ethereum) {
    throw new Error('No EVM wallet found. Connect MetaMask first.');
  }

  const intent = buildIntent(opts);

  // 1) Explicit permission for this origin + account (fixes 4100)
  const accounts = (await ethereum.request({
    method: 'eth_requestAccounts',
  })) as string[];
  const account = accounts?.[0] as Address | undefined;
  if (!account) {
    throw new Error('No account authorized. Unlock MetaMask and connect again.');
  }

  // 2) Base Sepolia before any write
  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x14a34' }], // 84532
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
            rpcUrls: [BASE_SEPOLIA_RPC],
            blockExplorerUrls: ['https://sepolia.basescan.org'],
          },
        ],
      });
      await ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x14a34' }],
      });
    } else if (e?.code !== 4001) {
      throw new Error(
        'Could not switch to Base Sepolia. Select Base Sepolia in MetaMask and try again.'
      );
    } else {
      throw new Error('Network switch rejected in MetaMask');
    }
  }

  // 3) Wallet client WITH account (required for writeContract authorization)
  const wallet = createWalletClient({
    account,
    chain: baseSepolia,
    transport: custom(ethereum),
  });
  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(BASE_SEPOLIA_RPC),
  });

  const ethBal = await publicClient.getBalance({ address: account });
  if (ethBal < 100_000_000_000_000n) {
    throw new Error(
      `Wallet ${account} has only ${formatEther(ethBal)} ETH on Base Sepolia. ` +
        'Get test ETH from a Base Sepolia faucet, then retry.'
    );
  }

  // 4) approve
  let approveHash: Hex;
  try {
    approveHash = await wallet.writeContract({
      account,
      address: intent.usdc as Address,
      abi: ERC20_APPROVE_ABI,
      functionName: 'approve',
      args: [intent.tokenMessenger as Address, intent.amount6],
      chain: baseSepolia,
    });
  } catch (e: any) {
    const msg = e?.shortMessage || e?.message || String(e);
    if (/not been authorized|4100/i.test(msg)) {
      throw new Error(
        'MetaMask blocked the transaction. Open MetaMask → Connected sites, ' +
          'ensure this site can use your account, then click Pay again and approve the request.'
      );
    }
    throw new Error(
      `USDC approve failed: ${msg}. Confirm Base Sepolia and a little ETH for gas.`
    );
  }
  await publicClient.waitForTransactionReceipt({ hash: approveHash });

  // 5) burn
  let burnHash: Hex;
  try {
    burnHash = await wallet.sendTransaction({
      account,
      to: intent.tokenMessenger as Address,
      data: intent.burnData,
      chain: baseSepolia,
      value: 0n,
    });
  } catch (e: any) {
    const msg = e?.shortMessage || e?.message || String(e);
    throw new Error(
      `CCTP burn failed: ${msg}. Ensure enough USDC on Base Sepolia (Circle faucet).`
    );
  }
  await publicClient.waitForTransactionReceipt({ hash: burnHash });

  return { approveTx: approveHash, burnTx: burnHash, intent };
}