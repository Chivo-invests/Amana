# Demo yield (testnet only)

AmanaCore is its own mock vault. Invoices and savings earn a simple 5% APY, paid only from a
separately funded **yield reserve**. An empty reserve pays principal and no interest.
Savings interest is added to the balance at the next release or withdrawal.
This is not production yield. `set_yield_adapter` is still not wired to an external vault.

## Deploy and seed

Do a fresh deploy. Don't `upgrade` an old contract: its existing funds would not be tracked.

1. Create and fund a key: `stellar keys generate admin --network testnet --fund`
2. Add a USDC trustline:
   `stellar tx new change-trust --source admin --network testnet --line USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
3. Get testnet USDC from https://faucet.circle.com (choose Stellar testnet).
4. `scripts/deploy-testnet.sh admin`
5. `scripts/fund-yield.sh admin <contract id> 10`

Do not send a plain USDC transfer to seed the reserve: it counts as an unallocated invoice payment.

## After deploying

- Set `PUBLIC_AMANA_CORE_ID` (web) and `AMANA_CORE_ID` (relayer) to the new id.
- Start the relayer on an empty database, because invoice ids restart at 1.

After a testnet reset, repeat all of the steps.
