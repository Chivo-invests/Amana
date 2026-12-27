#!/usr/bin/env bash
# Deploy a fresh AmanaCore to testnet. Usage: scripts/deploy-testnet.sh <stellar key name>
set -euo pipefail
KEY="${1:?usage: $0 <stellar key name>}"
# Circle USDC on testnet (Stellar Asset Contract)
USDC="${USDC_SAC:-CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA}"
cd "$(dirname "$0")/.."
stellar contract build >&2
ID=$(stellar contract deploy --wasm target/wasm32v1-none/release/amana_core.wasm --source "$KEY" --network testnet)
# yield_adapter is unused by the demo vault, so the contract's own id is passed
stellar contract invoke --id "$ID" --source "$KEY" --network testnet -- \
  initialize --admin "$(stellar keys address "$KEY")" --usdc "$USDC" --yield_adapter "$ID"
echo "AmanaCore: $ID"
