#!/usr/bin/env bash
# Seed or top up the yield reserve. Usage: scripts/fund-yield.sh <key name> <contract id> <USDC, whole number>
set -euo pipefail
KEY="${1:?key name}"; ID="${2:?contract id}"; USDC="${3:?amount in USDC}"
stellar contract invoke --id "$ID" --source "$KEY" --network testnet -- \
  fund_yield_reserve --from "$(stellar keys address "$KEY")" --amount "$((USDC * 10000000))"
stellar contract invoke --id "$ID" --source "$KEY" --network testnet -- get_totals
