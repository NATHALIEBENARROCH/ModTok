#!/usr/bin/env bash
# ModTok: save the LiveKit keys (live video) and the Claude key (AI stylist) in Supabase.
# Keys are typed hidden and never saved on this Mac.
# Run from the modtok folder:  bash scripts/set-live-keys.sh
set -euo pipefail
PROJECT_REF="nfklspshcnthsoholtjc"

printf '\nModTok: save the keys for ModTok Live and Style me\n'
printf '%s\n' '-------------------------------------------------'
printf 'Paste each one, then press Return. Secret keys do not show while you paste. That is normal.\n\n'

read -r -p "LiveKit URL (starts with wss://): " LKU
[[ "$LKU" == wss://* ]] || { printf 'Stopped: the LiveKit URL starts with wss://. Nothing was changed.\n'; exit 1; }
read -r -s -p "LiveKit API key (starts with API): " LKK; printf '\n'
[[ -n "$LKK" ]] || { printf 'Stopped: no API key. Nothing was changed.\n'; exit 1; }
read -r -s -p "LiveKit secret: " LKS; printf '\n'
[[ -n "$LKS" ]] || { printf 'Stopped: no secret. Nothing was changed.\n'; exit 1; }
read -r -s -p "Claude API key (starts with sk-ant-), or just press Return to skip: " AK; printf '\n'
if [[ -n "$AK" && "$AK" != sk-ant-* ]]; then
  printf 'Stopped: the Claude key starts with sk-ant-. Nothing was changed.\n'; exit 1
fi

printf '\nSaving in Supabase (a browser window may open the first time; click Authorize)...\n'
if [[ -n "$AK" ]]; then
  npx --yes supabase@latest secrets set --project-ref "$PROJECT_REF" \
    LIVEKIT_URL="$LKU" LIVEKIT_API_KEY="$LKK" LIVEKIT_API_SECRET="$LKS" ANTHROPIC_API_KEY="$AK"
else
  npx --yes supabase@latest secrets set --project-ref "$PROJECT_REF" \
    LIVEKIT_URL="$LKU" LIVEKIT_API_KEY="$LKK" LIVEKIT_API_SECRET="$LKS"
fi
unset LKU LKK LKS AK
printf '\nDONE. The keys are saved.\n'
