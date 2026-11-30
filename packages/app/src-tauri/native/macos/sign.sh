#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" == --help ]]; then
  echo 'Usage: bash sign.sh --setup|--check|--dev|--debug-bundle|--build [tauri build options]'
  exit 0
fi
if [[ "$(uname -s)" != Darwin ]]; then
  echo 'macOS 签名命令需要在 macOS 上运行。' >&2
  exit 1
fi

app_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
local_identity=tinysnip
identity="${APPLE_SIGNING_IDENTITY:-$local_identity}"
signing_dir="${TINYSNIP_SIGNING_DIR:-$HOME/.config/tinysnip/signing}"
p12="$signing_dir/$local_identity.p12"
keychain="$HOME/Library/Keychains/login.keychain-db"

find_identity() {
  security find-identity -v -p codesigning | awk -v name="$identity" '
    $2 == name || index($0, "\"" name "\"") { print; found = 1 }
    END { exit !found }
  '
}

check_identity() {
  if ! find_identity; then
    echo "未找到 macOS 签名身份 $identity。请先运行 pnpm -w macos:generate-p12。" >&2
    return 1
  fi
}

setup_identity() (
  if find_identity; then return; fi
  if [[ "$identity" != "$local_identity" ]]; then
    check_identity
    return
  fi

  umask 077
  mkdir -p "$signing_dir"
  if [[ -e "$p12" ]]; then
    echo "已有证书备份 $p12。请恢复到登录钥匙串并信任它，以保留原来的签名身份。" >&2
    return 1
  fi
  if [[ -z "${TINYSNIP_CERTIFICATE_PASSWORD:-}" ]]; then
    read -r -s -p '设置 tinysnip.p12 的备份密码：' TINYSNIP_CERTIFICATE_PASSWORD
    echo
  fi
  : "${TINYSNIP_CERTIFICATE_PASSWORD:?证书备份密码不能为空}"
  export TINYSNIP_CERTIFICATE_PASSWORD

  local temporary
  temporary="$(mktemp -d "$signing_dir/setup.XXXXXXXX")"
  trap 'rm -f -- "$temporary/openssl.cnf" "$temporary/key.pem" "$temporary/cert.pem" "$temporary/identity.p12"; rmdir -- "$temporary"' EXIT
  cat > "$temporary/openssl.cnf" <<'OPENSSL_CONFIG'
[req]
prompt = no
distinguished_name = subject
x509_extensions = codesign

[subject]
CN = tinysnip
O = TinySnip local development

[codesign]
basicConstraints = critical, CA:true
keyUsage = critical, digitalSignature, keyCertSign
extendedKeyUsage = codeSigning
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid:always
OPENSSL_CONFIG
  openssl req -x509 -newkey rsa:3072 -sha256 -days 3650 -nodes \
    -config "$temporary/openssl.cnf" -keyout "$temporary/key.pem" -out "$temporary/cert.pem"
  openssl pkcs12 -export -name "$identity" -inkey "$temporary/key.pem" \
    -in "$temporary/cert.pem" -out "$temporary/identity.p12" \
    -passout env:TINYSNIP_CERTIFICATE_PASSWORD
  # 先保存备份。钥匙串导入或信任失败时仍可恢复同一张证书。
  ln "$temporary/identity.p12" "$p12"
  security import "$p12" -k "$keychain" -P "$TINYSNIP_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
  security add-trusted-cert -r trustRoot -p codeSign -k "$keychain" "$temporary/cert.pem"
  check_identity
  echo "签名证书备份已保存到 $p12"
)

signed_build() (
  check_identity >/dev/null
  cd "$app_dir"
  if [[ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]]; then
    set -- --config src-tauri/tauri.local.conf.json "$@"
  fi
  APPLE_SIGNING_IDENTITY="$identity" pnpm exec tauri build "$@"
)

debug_bundle() {
  CARGO_PROFILE_DEV_DEBUG=2 signed_build --debug --bundles app \
    --config '{"bundle":{"createUpdaterArtifacts":false,"macOS":{"entitlements":"native/macos/Debug.entitlements.plist"}}}'
}

case "${1:-}" in
  --setup) setup_identity ;;
  --check) check_identity ;;
  --dev)
    debug_bundle
    open "$app_dir/src-tauri/target/debug/bundle/macos/TinySnip.app"
    ;;
  --debug-bundle) debug_bundle ;;
  --build) shift; signed_build "$@" ;;
  *) echo '请运行 bash sign.sh --help 查看用法。' >&2; exit 1 ;;
esac
