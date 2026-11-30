#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${APPLE_CERTIFICATE:-}" && -z "${APPLE_CERTIFICATE_PASSWORD:-}" ]]; then
  echo 'APPLE_SIGNING_IDENTITY=-' >> "$GITHUB_ENV"
  echo '未配置 macOS 证书，使用临时签名。'
  exit 0
fi

: "${APPLE_CERTIFICATE:?需要设置 APPLE_CERTIFICATE}"
: "${APPLE_CERTIFICATE_PASSWORD:?需要设置 APPLE_CERTIFICATE_PASSWORD}"

signing_dir="$(mktemp -d "$RUNNER_TEMP/tinysnip-signing.XXXXXXXX")"
keychain="$signing_dir/signing.keychain-db"
certificate="$signing_dir/signing.p12"
keychain_password="$(openssl rand -hex 24)"
trap 'rm -f -- "$certificate" "$signing_dir/tinysnip.pem"' EXIT

printf '%s' "$APPLE_CERTIFICATE" | base64 -D > "$certificate"
security create-keychain -p "$keychain_password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$keychain_password" "$keychain"
security import "$certificate" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$keychain_password" "$keychain"
security list-keychains -d user -s "$keychain"

find_identity() {
  security find-identity -v -p codesigning "$keychain" | awk 'NR == 1 && $1 == "1)" { print $2 }'
}

identity="$(find_identity)"
if [[ -z "$identity" ]]; then
  # 与本地开发共用 tinysnip 自签名证书时，CI 钥匙串也需要信任它。
  security find-certificate -c tinysnip -p "$keychain" > "$signing_dir/tinysnip.pem"
  sudo -n security add-trusted-cert -d -r trustRoot -p codeSign \
    -k /Library/Keychains/System.keychain "$signing_dir/tinysnip.pem"
  identity="$(find_identity)"
fi
: "${identity:?未找到可用的 macOS 签名身份}"
echo "APPLE_SIGNING_IDENTITY=$identity" >> "$GITHUB_ENV"
