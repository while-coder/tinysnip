const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createInterface } = require('node:readline/promises');

const root = resolve(__dirname, '..');
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const bumpTypes = ['major', 'minor', 'patch'];
const versionFiles = [
  ['package.json', /("version"\s*:\s*")([^"]+)(")/],
  ['packages/app/package.json', /("version"\s*:\s*")([^"]+)(")/],
  ['packages/app/src-tauri/Cargo.toml', /(\[package\][^[]*?^version\s*=\s*")([^"]+)(")/m],
  ['packages/app/src-tauri/Cargo.lock', /(\[\[package\]\]\r?\nname = "tinysnip"\r?\nversion = ")([^"]+)(")/],
];

function git(args, stdio) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio })?.trim();
}

function readVersions() {
  return versionFiles.map(([file, pattern]) => {
    const path = resolve(root, file);
    const content = readFileSync(path, 'utf8');
    const version = content.match(pattern)?.[2];
    if (!versionPattern.test(version ?? '')) {
      throw new Error(`${file} 没有有效的版本号（X.Y.Z）`);
    }
    return { file, path, content, pattern, version };
  });
}

function releaseVersion(current, argument) {
  const index = bumpTypes.indexOf(argument);
  if (index < 0) return argument ?? current;

  const parts = current.split('.').map(BigInt);
  parts[index] += 1n;
  return parts.map((part, partIndex) => partIndex <= index ? part : 0).join('.');
}

async function confirm(prompt) {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await input.question(`${prompt} [y/N] `);
    return answer.trim().toLowerCase() === 'y';
  } finally {
    input.close();
  }
}

function checkRemoteTag(tagRef) {
  const result = spawnSync('git', ['ls-remote', '--exit-code', '--refs', 'origin', tagRef], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status === 0) throw new Error(`origin 上已存在 ${tagRef}，请选择新版本或在 GitHub 上重跑原工作流`);
  if (result.status !== 2) throw new Error(`无法检查 origin 上的 ${tagRef}`);
}

function checkCleanTree() {
  const status = git(['status', '--porcelain']);
  if (status) throw new Error(`工作区有未提交的改动\n${status}`);
}

async function main(args) {
  const [argument] = args;
  if (args.length > 1 || (argument !== undefined && argument !== '--help' &&
    !bumpTypes.includes(argument) && !versionPattern.test(argument))) {
    throw new Error('用法：pnpm release [patch|minor|major|X.Y.Z]');
  }
  if (argument === '--help') {
    console.log('pnpm release                          确认后发布当前已提交的版本');
    console.log('pnpm release patch|minor|major|X.Y.Z   准备版本文件，提交后运行 pnpm release');
    return;
  }

  const versions = readVersions();
  const current = versions[0].version;
  const version = releaseVersion(current, argument);
  const tag = `v${version}`;
  const mismatched = versions.filter((entry) => entry.version !== version);
  if (argument !== undefined) {
    console.log(`准备发布 ${tag}`);
    for (const { file, path, version: previous, content, pattern } of mismatched) {
      const updated = content.replace(pattern, (_, prefix, _version, suffix) => `${prefix}${version}${suffix}`);
      writeFileSync(path, updated);
      console.log(`${file}  ${previous} → ${version}`);
    }
    console.log(`在 CHANGELOG.md 添加 ## ${version}，提交这些改动后运行 pnpm release。`);
    return;
  }
  if (mismatched.length) {
    throw new Error(`应用版本与根版本不一致，请运行 pnpm release ${current} 同步版本文件`);
  }

  checkCleanTree();
  const branchRef = git(['symbolic-ref', '--quiet', 'HEAD'], 'pipe');
  const branch = branchRef.slice('refs/heads/'.length);
  const commit = git(['rev-parse', 'HEAD']);
  const tagRef = `refs/tags/${tag}`;
  const existingTag = git(['for-each-ref', '--format=%(refname)', tagRef]).split('\n').includes(tagRef);
  if (existingTag && git(['rev-parse', `${tagRef}^{commit}`]) !== commit) {
    throw new Error(`本地标签 ${tag} 指向其他提交，请检查标签或选择新版本`);
  }
  const changelog = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8');
  if (!changelog.split(/\r?\n/).some((line) => line.trim().split(/\s+/).slice(0, 2).join(' ') === `## ${version}`)) {
    console.warn(`CHANGELOG.md 缺少 ## ${version} 小节，工作流将使用默认发布说明`);
  }
  checkRemoteTag(tagRef);
  if (!await confirm(`将 ${branch} 和标签 ${tag} 推送到 origin 以触发 Release。继续？`)) {
    console.log('已取消发布。');
    return;
  }

  checkCleanTree();
  if (git(['symbolic-ref', '--quiet', 'HEAD']) !== branchRef || git(['rev-parse', 'HEAD']) !== commit) {
    throw new Error('确认期间当前分支或提交发生变化，请重新运行 pnpm release');
  }
  if (!existingTag) git(['tag', '-a', tag, '-m', `TinySnip ${tag}`, commit]);
  const tagObject = git(['rev-parse', tagRef]);
  if (git(['rev-parse', `${tagObject}^{commit}`]) !== commit) {
    throw new Error(`标签 ${tag} 指向的提交已变化，请检查标签`);
  }
  git(['push', '--atomic', 'origin', `${commit}:${branchRef}`, `${tagObject}:${tagRef}`], 'inherit');
  console.log(`已推送 ${tag}，请在 GitHub Actions 查看 Release 进度。`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`发布失败：${error.message}`);
  process.exitCode = 1;
});
