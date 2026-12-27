import {Config, Totals, Invoice, SavingsBalance, CreateInvoiceResult, YieldPosition} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Upgrade contract WASM. Admin only.
   * Deploy the new WASM first, then pass its hash here.
   */
  upgrade(args: { new_wasm_hash: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  get_config(options?: MethodOptions): Promise<AssembledTransaction<Config>>;
  /**
   * Escrow, savings and yield reserve currently held.
   */
  get_totals(options?: MethodOptions): Promise<AssembledTransaction<Totals>>;
  /**
   * One-time setup. Sets USDC SAC address, admin, and initial yield adapter.
   */
  initialize(args: { admin: string | Address; usdc: string | Address; yield_adapter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  /**
   * Called after USDC has been received for a specific muxed deposit.
   * Transitions invoice Created → Funded and supplies principal to yield.
   *
   * Auth: anyone (relayer / frontend). Must supply exact invoice amount
   * (no partial funding in v1). In production the caller must also ensure
   * real USDC arrived; Phase 2 accounts for the amount and routes to mock yield.
   */
  on_deposit(args: { muxed_id: bigint; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  set_paused(args: { paused: boolean }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  get_invoice(args: { invoice_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Invoice, Error>>>;
  get_savings(args: { freelancer: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<SavingsBalance | null>>;
  /**
   * Cancel an invoice that is still in Created state.
   * Auth: freelancer only.
   */
  cancel_invoice(args: { invoice_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  /**
   * Client Passkey path: authenticate as client, claim releaser role,
   * and immediately release the Funded invoice.
   *
   * If the invoice was created without a specific client, the caller
   * becomes the client. If a client was set at creation, only that
   * address may claim.
   */
  claim_releaser(args: { invoice_id: bigint; client: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  /**
   * Create a new invoice.
   *
   * Auth: freelancer (Passkey Smart Account).
   * `claim_secret` is provided by the client (32 random bytes).
   * Only its SHA-256 hash is stored on-chain; the secret is echoed in the result
   * so tooling that does get a return value still works.
   */
  create_invoice(args: { freelancer: string | Address; amount: bigint; save_bps: number; description: string; client: string | Address | null; claim_secret: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Result<CreateInvoiceResult, Error>>>;
  /**
   * Withdraw part or all of a freelancer's savings balance.
   * Auth: freelancer. Accrued interest is added to the balance first.
   */
  withdraw_savings(args: { freelancer: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  get_invoice_yield(args: { invoice_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<YieldPosition | null>>;
  /**
   * A freelancer's savings including interest the reserve can currently pay.
   */
  get_yield_balance(args: { owner: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  set_yield_adapter(args: { adapter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  /**
   * Seed or top up the USDC that pays demo yield. A plain transfer to the
   * contract is NOT counted as reserve: use this function.
   */
  fund_yield_reserve(args: { from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  /**
   * Release a Funded invoice using the one-time claim secret.
   * Auth: holder of the secret (typically the client). No require_auth —
   * possession of the secret is the authorization.
   */
  release_with_secret(args: { invoice_id: bigint; claim_secret: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Result<[], Error>>>;
  /**
   * Resolve muxed_id → invoice_id (useful for deposit routers).
   */
  get_invoice_id_by_muxed(args: { muxed_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint | null>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAFZVcGdyYWRlIGNvbnRyYWN0IFdBU00uIEFkbWluIG9ubHkuCkRlcGxveSB0aGUgbmV3IFdBU00gZmlyc3QsIHRoZW4gcGFzcyBpdHMgaGFzaCBoZXJlLgAAAAAAB3VwZ3JhZGUAAAAAAQAAAAAAAAANbmV3X3dhc21faGFzaAAAAAAAA+4AAAAgAAAAAQAAA+kAAAPtAAAAAAAAAAM=", "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAADgAAAAAAAAAOTm90SW5pdGlhbGl6ZWQAAAAAAAEAAAAAAAAAEkFscmVhZHlJbml0aWFsaXplZAAAAAAAAgAAAAAAAAAMVW5hdXRob3JpemVkAAAAAwAAAAAAAAAPSW52b2ljZU5vdEZvdW5kAAAAAAQAAAAAAAAADUludmFsaWRTdGF0dXMAAAAAAAAFAAAAAAAAAA1JbnZhbGlkQW1vdW50AAAAAAAABgAAAAAAAAAOSW52YWxpZFNhdmVCcHMAAAAAAAcAAAAAAAAAD0NsYWltU2VjcmV0VXNlZAAAAAAIAAAAAAAAABNDbGFpbVNlY3JldE1pc21hdGNoAAAAAAkAAAAAAAAAE0luc3VmZmljaWVudEJhbGFuY2UAAAAACgAAAAAAAAAGUGF1c2VkAAAAAAALAAAAAAAAAA5NdXhlZENvbGxpc2lvbgAAAAAADAAAAAAAAAAOQW1vdW50TWlzbWF0Y2gAAAAAAA0AAAAAAAAAD0FscmVhZHlSZWxlYXNlZAAAAAAO", "AAAAAAAAAAAAAAAKZ2V0X2NvbmZpZwAAAAAAAAAAAAEAAAfQAAAABkNvbmZpZwAA", "AAAAAAAAADFFc2Nyb3csIHNhdmluZ3MgYW5kIHlpZWxkIHJlc2VydmUgY3VycmVudGx5IGhlbGQuAAAAAAAACmdldF90b3RhbHMAAAAAAAAAAAABAAAH0AAAAAZUb3RhbHMAAA==", "AAAAAAAAAEhPbmUtdGltZSBzZXR1cC4gU2V0cyBVU0RDIFNBQyBhZGRyZXNzLCBhZG1pbiwgYW5kIGluaXRpYWwgeWllbGQgYWRhcHRlci4AAAAKaW5pdGlhbGl6ZQAAAAAAAwAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAR1c2RjAAAAEwAAAAAAAAANeWllbGRfYWRhcHRlcgAAAAAAABMAAAABAAAD6QAAA+0AAAAAAAAAAw==", "AAAAAAAAAWFDYWxsZWQgYWZ0ZXIgVVNEQyBoYXMgYmVlbiByZWNlaXZlZCBmb3IgYSBzcGVjaWZpYyBtdXhlZCBkZXBvc2l0LgpUcmFuc2l0aW9ucyBpbnZvaWNlIENyZWF0ZWQg4oaSIEZ1bmRlZCBhbmQgc3VwcGxpZXMgcHJpbmNpcGFsIHRvIHlpZWxkLgoKQXV0aDogYW55b25lIChyZWxheWVyIC8gZnJvbnRlbmQpLiBNdXN0IHN1cHBseSBleGFjdCBpbnZvaWNlIGFtb3VudAoobm8gcGFydGlhbCBmdW5kaW5nIGluIHYxKS4gSW4gcHJvZHVjdGlvbiB0aGUgY2FsbGVyIG11c3QgYWxzbyBlbnN1cmUKcmVhbCBVU0RDIGFycml2ZWQ7IFBoYXNlIDIgYWNjb3VudHMgZm9yIHRoZSBhbW91bnQgYW5kIHJvdXRlcyB0byBtb2NrIHlpZWxkLgAAAAAAAApvbl9kZXBvc2l0AAAAAAACAAAAAAAAAAhtdXhlZF9pZAAAAAYAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAD7QAAAAAAAAAD", "AAAAAAAAAAAAAAAKc2V0X3BhdXNlZAAAAAAAAQAAAAAAAAAGcGF1c2VkAAAAAAABAAAAAQAAA+kAAAPtAAAAAAAAAAM=", "AAAAAAAAAAAAAAALZ2V0X2ludm9pY2UAAAAAAQAAAAAAAAAKaW52b2ljZV9pZAAAAAAABgAAAAEAAAPpAAAH0AAAAAdJbnZvaWNlAAAAAAM=", "AAAAAAAAAAAAAAALZ2V0X3NhdmluZ3MAAAAAAQAAAAAAAAAKZnJlZWxhbmNlcgAAAAAAEwAAAAEAAAPoAAAH0AAAAA5TYXZpbmdzQmFsYW5jZQAA", "AAAAAAAAAEhDYW5jZWwgYW4gaW52b2ljZSB0aGF0IGlzIHN0aWxsIGluIENyZWF0ZWQgc3RhdGUuCkF1dGg6IGZyZWVsYW5jZXIgb25seS4AAAAOY2FuY2VsX2ludm9pY2UAAAAAAAEAAAAAAAAACmludm9pY2VfaWQAAAAAAAYAAAABAAAD6QAAA+0AAAAAAAAAAw==", "AAAAAAAAAQFDbGllbnQgUGFzc2tleSBwYXRoOiBhdXRoZW50aWNhdGUgYXMgY2xpZW50LCBjbGFpbSByZWxlYXNlciByb2xlLAphbmQgaW1tZWRpYXRlbHkgcmVsZWFzZSB0aGUgRnVuZGVkIGludm9pY2UuCgpJZiB0aGUgaW52b2ljZSB3YXMgY3JlYXRlZCB3aXRob3V0IGEgc3BlY2lmaWMgY2xpZW50LCB0aGUgY2FsbGVyCmJlY29tZXMgdGhlIGNsaWVudC4gSWYgYSBjbGllbnQgd2FzIHNldCBhdCBjcmVhdGlvbiwgb25seSB0aGF0CmFkZHJlc3MgbWF5IGNsYWltLgAAAAAAAA5jbGFpbV9yZWxlYXNlcgAAAAAAAgAAAAAAAAAKaW52b2ljZV9pZAAAAAAABgAAAAAAAAAGY2xpZW50AAAAAAATAAAAAQAAA+kAAAPtAAAAAAAAAAM=", "AAAAAAAAAP5DcmVhdGUgYSBuZXcgaW52b2ljZS4KCkF1dGg6IGZyZWVsYW5jZXIgKFBhc3NrZXkgU21hcnQgQWNjb3VudCkuCmBjbGFpbV9zZWNyZXRgIGlzIHByb3ZpZGVkIGJ5IHRoZSBjbGllbnQgKDMyIHJhbmRvbSBieXRlcykuCk9ubHkgaXRzIFNIQS0yNTYgaGFzaCBpcyBzdG9yZWQgb24tY2hhaW47IHRoZSBzZWNyZXQgaXMgZWNob2VkIGluIHRoZSByZXN1bHQKc28gdG9vbGluZyB0aGF0IGRvZXMgZ2V0IGEgcmV0dXJuIHZhbHVlIHN0aWxsIHdvcmtzLgAAAAAADmNyZWF0ZV9pbnZvaWNlAAAAAAAGAAAAAAAAAApmcmVlbGFuY2VyAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAACHNhdmVfYnBzAAAABAAAAAAAAAALZGVzY3JpcHRpb24AAAAAEAAAAAAAAAAGY2xpZW50AAAAAAPoAAAAEwAAAAAAAAAMY2xhaW1fc2VjcmV0AAAD7gAAACAAAAABAAAD6QAAB9AAAAATQ3JlYXRlSW52b2ljZVJlc3VsdAAAAAAD", "AAAAAAAAAHlXaXRoZHJhdyBwYXJ0IG9yIGFsbCBvZiBhIGZyZWVsYW5jZXIncyBzYXZpbmdzIGJhbGFuY2UuCkF1dGg6IGZyZWVsYW5jZXIuIEFjY3J1ZWQgaW50ZXJlc3QgaXMgYWRkZWQgdG8gdGhlIGJhbGFuY2UgZmlyc3QuAAAAAAAAEHdpdGhkcmF3X3NhdmluZ3MAAAACAAAAAAAAAApmcmVlbGFuY2VyAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAABAAAD6QAAA+0AAAAAAAAAAw==", "AAAAAAAAAAAAAAARZ2V0X2ludm9pY2VfeWllbGQAAAAAAAABAAAAAAAAAAppbnZvaWNlX2lkAAAAAAAGAAAAAQAAA+gAAAfQAAAADVlpZWxkUG9zaXRpb24AAAA=", "AAAAAAAAAEhBIGZyZWVsYW5jZXIncyBzYXZpbmdzIGluY2x1ZGluZyBpbnRlcmVzdCB0aGUgcmVzZXJ2ZSBjYW4gY3VycmVudGx5IHBheS4AAAARZ2V0X3lpZWxkX2JhbGFuY2UAAAAAAAABAAAAAAAAAAVvd25lcgAAAAAAABMAAAABAAAACw==", "AAAAAAAAAAAAAAARc2V0X3lpZWxkX2FkYXB0ZXIAAAAAAAABAAAAAAAAAAdhZGFwdGVyAAAAABMAAAABAAAD6QAAA+0AAAAAAAAAAw==", "AAAAAAAAAHxTZWVkIG9yIHRvcCB1cCB0aGUgVVNEQyB0aGF0IHBheXMgZGVtbyB5aWVsZC4gQSBwbGFpbiB0cmFuc2ZlciB0byB0aGUKY29udHJhY3QgaXMgTk9UIGNvdW50ZWQgYXMgcmVzZXJ2ZTogdXNlIHRoaXMgZnVuY3Rpb24uAAAAEmZ1bmRfeWllbGRfcmVzZXJ2ZQAAAAAAAgAAAAAAAAAEZnJvbQAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAD7QAAAAAAAAAD", "AAAAAAAAAK9SZWxlYXNlIGEgRnVuZGVkIGludm9pY2UgdXNpbmcgdGhlIG9uZS10aW1lIGNsYWltIHNlY3JldC4KQXV0aDogaG9sZGVyIG9mIHRoZSBzZWNyZXQgKHR5cGljYWxseSB0aGUgY2xpZW50KS4gTm8gcmVxdWlyZV9hdXRoIOKAlApwb3NzZXNzaW9uIG9mIHRoZSBzZWNyZXQgaXMgdGhlIGF1dGhvcml6YXRpb24uAAAAABNyZWxlYXNlX3dpdGhfc2VjcmV0AAAAAAIAAAAAAAAACmludm9pY2VfaWQAAAAAAAYAAAAAAAAADGNsYWltX3NlY3JldAAAA+4AAAAgAAAAAQAAA+kAAAPtAAAAAAAAAAM=", "AAAAAAAAAD1SZXNvbHZlIG11eGVkX2lkIOKGkiBpbnZvaWNlX2lkICh1c2VmdWwgZm9yIGRlcG9zaXQgcm91dGVycykuAAAAAAAAF2dldF9pbnZvaWNlX2lkX2J5X211eGVkAAAAAAEAAAAAAAAACG11eGVkX2lkAAAABgAAAAEAAAPoAAAABg==", "AAAAAQAAAClDb25maWd1cmF0aW9uIHN0b3JlZCBpbiBpbnN0YW5jZSBzdG9yYWdlLgAAAAAAAAAAAAAGQ29uZmlnAAAAAAAFAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAAD25leHRfaW52b2ljZV9pZAAAAAAGAAAAAAAAAAZwYXVzZWQAAAAAAAEAAAAAAAAABHVzZGMAAAATAAAAAAAAAA15aWVsZF9hZGFwdGVyAAAAAAAAEw==", "AAAAAQAAAR5QcmltYXJ5IGludm9pY2UgcmVjb3JkLgoKLSBgaWRgIGlzIGEgbW9ub3RvbmljIHU2NCBhc3NpZ25lZCBieSB0aGUgY29udHJhY3QuCi0gYGNsYWltX2hhc2hgIGlzIHRoZSBoYXNoIG9mIHRoZSBvbmUtdGltZSBjbGFpbSBzZWNyZXQgKGhpZ2gtZW50cm9weSkuCi0gYHNhdmVfYnBzYCBpcyB0aGUgYXV0by1zYXZlIHJhdGlvIGluIGJhc2lzIHBvaW50cyAoMOKAkzEwXzAwMCkuCi0gYG11eGVkX2lkYCBpcyB0aGUgNjQtYml0IG11eGVkIGlkZW50aWZpZXIgdXNlZCB0byBmb3JtIHRoZSBXLWFkZHJlc3MuAAAAAAAAAAAAB0ludm9pY2UAAAAADAAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAApjbGFpbV9oYXNoAAAAAAPuAAAAIAAAAAAAAAAGY2xpZW50AAAAAAATAAAAAAAAAApjcmVhdGVkX2F0AAAAAAAGAAAAAAAAAAtkZXNjcmlwdGlvbgAAAAAQAAAAAAAAAApmcmVlbGFuY2VyAAAAAAATAAAAAAAAAAlmdW5kZWRfYXQAAAAAAAPoAAAABgAAAAAAAAACaWQAAAAAAAYAAAAAAAAACG11eGVkX2lkAAAABgAAAAAAAAALcmVsZWFzZWRfYXQAAAAD6AAAAAYAAAAAAAAACHNhdmVfYnBzAAAABAAAAAAAAAAGc3RhdHVzAAAAAAfQAAAADUludm9pY2VTdGF0dXMAAAA=", "AAAAAgAAAJBMaWZlY3ljbGUgc3RhdGVzIG9mIGFuIGludm9pY2UuCkxvY2tlZDogQ3JlYXRlZCDihpIgRnVuZGVkIOKGkiBSZWxlYXNlZCB8IENhbmNlbGxlZApObyBwYXJ0aWFsIGZ1bmRpbmcgaW4gdjEuIENhbmNlbCBvbmx5IGFsbG93ZWQgd2hpbGUgQ3JlYXRlZC4AAAAAAAAADUludm9pY2VTdGF0dXMAAAAAAAAEAAAAAAAAAAAAAAAHQ3JlYXRlZAAAAAAAAAAAAAAAAAZGdW5kZWQAAAAAAAAAAAAAAAAACFJlbGVhc2VkAAAAAAAAAAAAAAAJQ2FuY2VsbGVkAAAA", "AAAAAQAAAEFTbmFwc2hvdCBvZiBhIHlpZWxkIHBvc2l0aW9uIGZvciBhIGdpdmVuIGludm9pY2Ugb3IgZ2xvYmFsIHZhdWx0LgAAAAAAAAAAAAANWWllbGRQb3NpdGlvbgAAAAAAAAQAAAAAAAAAEGFjY3J1ZWRfZXN0aW1hdGUAAAALAAAAAAAAAAphZGFwdGVyX2lkAAAAAAAEAAAAAAAAAAlwcmluY2lwYWwAAAAAAAALAAAAAAAAAAZzaGFyZXMAAAAAAAs=", "AAAAAQAAADpQZXItZnJlZWxhbmNlciBzYXZpbmdzIGJhbGFuY2UgaGVsZCBpbiB0aGUgeWllbGQgcG9zaXRpb24uAAAAAAAAAAAADlNhdmluZ3NCYWxhbmNlAAAAAAAEAAAAAAAAAApmcmVlbGFuY2VyAAAAAAATAAAAAAAAAAxsYXN0X3VwZGF0ZWQAAAAGAAAAAAAAAAlwcmluY2lwYWwAAAAAAAALAAAAAAAAAAZzaGFyZXMAAAAAAAs=", "AAAAAQAAAGxSZXN1bHQgcmV0dXJuZWQgYnkgY3JlYXRlX2ludm9pY2Ugc28gdGhlIGZyb250ZW5kIGNhbgpidWlsZCB0aGUgcGF5bWVudCBsaW5rIGFuZCBzaG93IHRoZSBjbGFpbSBzZWNyZXQgb25jZS4AAAAAAAAAE0NyZWF0ZUludm9pY2VSZXN1bHQAAAAAAwAAAAAAAAAMY2xhaW1fc2VjcmV0AAAD7gAAACAAAAAAAAAACmludm9pY2VfaWQAAAAAAAYAAAAAAAAACG11eGVkX2lkAAAABg==", "AAAAAQAAAIFVU0RDIG93ZWQgdG8gc29tZW9uZSwgb3Igc2V0IGFzaWRlIGZvciB5aWVsZC4gQW55dGhpbmcgYWJvdmUgdGhlIHN1bSBvZgp0aGVzZSBpcyBhbiB1bmFsbG9jYXRlZCBkZXBvc2l0IHdhaXRpbmcgZm9yIGBvbl9kZXBvc2l0YC4AAAAAAAAAAAAABlRvdGFscwAAAAAAAwAAAAAAAAAGZXNjcm93AAAAAAALAAAAAAAAAAdyZXNlcnZlAAAAAAsAAAAAAAAAB3NhdmluZ3MAAAAACw==", "AAAAAgAAABZTdG9yYWdlIGtleSBuYW1lc3BhY2UuAAAAAAAAAAAAB0RhdGFLZXkAAAAACQAAAAAAAAAXSW5zdGFuY2U6IGdsb2JhbCBDb25maWcAAAAABkNvbmZpZwAAAAAAAQAAABlQZXJzaXN0ZW50OiBJbnZvaWNlIGJ5IGlkAAAAAAAAB0ludm9pY2UAAAAAAQAAAAYAAAABAAAARVBlcnNpc3RlbnQ6IGNsYWltX2hhc2gg4oaSIGludm9pY2VfaWQgKHRvIHByZXZlbnQgcmV1c2UgLyBmb3IgbG9va3VwKQAAAAAAAAlDbGFpbUhhc2gAAAAAAAABAAAD7gAAACAAAAABAAAAJlBlcnNpc3RlbnQ6IGZyZWVsYW5jZXIgc2F2aW5ncyBiYWxhbmNlAAAAAAAHU2F2aW5ncwAAAAABAAAAEwAAAAEAAAA8UGVyc2lzdGVudDogeWllbGQgcG9zaXRpb24gdGllZCB0byBhbiBpbnZvaWNlICh3aGlsZSBGdW5kZWQpAAAADEludm9pY2VZaWVsZAAAAAEAAAAGAAAAAQAAADxQZXJzaXN0ZW50OiBtdXhlZF9pZCDihpIgaW52b2ljZV9pZCAoZGVwb3NpdCByb3V0aW5nIGhlbHBlcikAAAAOTXV4ZWRUb0ludm9pY2UAAAAAAAEAAAAGAAAAAQAAADlQZXJzaXN0ZW50OiB1c2VkIHNlY3JldHMgKHRvIG1hcmsgY2xhaW0gc2VjcmV0cyBhcyBzcGVudCkAAAAAAAAKVXNlZFNlY3JldAAAAAAAAQAAA+4AAAAgAAAAAQAAAD1QZXJzaXN0ZW50OiBpbnZvaWNlIGlkIHdob3NlIGNsaWVudCBoYXMgY2xhaW1lZCByZWxlYXNlciByb2xlAAAAAAAAD1JlbGVhc2VyQ2xhaW1lZAAAAAABAAAABgAAAAAAAAA2SW5zdGFuY2U6IGhvdyB0aGUgY29udHJhY3QncyBVU0RDIGJhbGFuY2UgaXMgYWxsb2NhdGVkAAAAAAAGVG90YWxzAAA="]),
      options
    );
  }

   static deploy<T = Client>(options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options);
  }
  public readonly fromJson = {
    upgrade : this.txFromJson<Result<[], Error>>,  get_config : this.txFromJson<Config>,  get_totals : this.txFromJson<Totals>,  initialize : this.txFromJson<Result<[], Error>>,  on_deposit : this.txFromJson<Result<[], Error>>,  set_paused : this.txFromJson<Result<[], Error>>,  get_invoice : this.txFromJson<Result<Invoice, Error>>,  get_savings : this.txFromJson<SavingsBalance | null>,  cancel_invoice : this.txFromJson<Result<[], Error>>,  claim_releaser : this.txFromJson<Result<[], Error>>,  create_invoice : this.txFromJson<Result<CreateInvoiceResult, Error>>,  withdraw_savings : this.txFromJson<Result<[], Error>>,  get_invoice_yield : this.txFromJson<YieldPosition | null>,  get_yield_balance : this.txFromJson<bigint>,  set_yield_adapter : this.txFromJson<Result<[], Error>>,  fund_yield_reserve : this.txFromJson<Result<[], Error>>,  release_with_secret : this.txFromJson<Result<[], Error>>,  get_invoice_id_by_muxed : this.txFromJson<bigint | null>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

}