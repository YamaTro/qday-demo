#!/usr/bin/env bash
# verify-hybrid.sh — read a QoreChain testnet transaction back from the public
# REST API and extract the hybrid-signature proof (Quantum Pass, Workshop 1
# step 8): tx code, the PQCHybridSignature extension, and the
# pqc_hybrid_verify event with status=verified.
#
# Usage: bash scripts/verify-hybrid.sh <TX_HASH>
# Saves the full JSON to ../evidence/<TX_HASH>.json (relative to qday-demo:
# evidence/ inside the project) when jq is available; otherwise prints a
# grep-based summary.
set -euo pipefail

HASH="${1:?usage: verify-hybrid.sh <TX_HASH>}"
REST="https://api-testnet.qore.host"
URL="${REST}/cosmos/tx/v1beta1/txs/${HASH}"

mkdir -p evidence
OUT="evidence/${HASH}.json"
curl -s "$URL" -o "$OUT"
echo "saved: $OUT"

if command -v jq >/dev/null 2>&1; then
  echo "--- tx_response.code (expect 0) ---"
  jq '.tx_response.code' "$OUT"
  echo "--- pqc_hybrid_verify events (expect status=verified) ---"
  jq '.tx_response.events[] | select(.type=="pqc_hybrid_verify")' "$OUT"
  echo "--- hybrid signature extension present? ---"
  grep -o "PQCHybridSignature" "$OUT" | head -1 || echo "NOT FOUND"
else
  echo "--- summary (no jq) ---"
  grep -o '"code":[0-9]*' "$OUT" | head -1 || true
  grep -o "pqc_hybrid_verify" "$OUT" | head -1 || echo "pqc_hybrid_verify NOT FOUND"
  grep -o "PQCHybridSignature" "$OUT" | head -1 || echo "PQCHybridSignature NOT FOUND"
fi
echo "explorer: https://explore.qore.network (switch to Testnet, search ${HASH})"
