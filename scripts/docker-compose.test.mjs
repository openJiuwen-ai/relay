/*
 * *
 *  * Copyright (C) Huawei Technologies Co., Ltd. 2026. All rights reserved.
 *  *
 */

/**
 * Docker Compose 开发环境约定（Issue #6）：
 *   - redis 服务映射到宿主机 6399、带 healthcheck、数据落卷
 *   - relay 服务等 redis 健康后再启动，REDIS_URL 指向 compose 网络里的 redis，
 *     并通过 OFFICE_CLAW_EXTERNAL_REDIS=1 让 start-dev.sh 不再拉本地 redis-server
 *   - 源码挂载，node_modules 用匿名卷
 *   - .env 不进镜像
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (relPath) => readFileSync(join(repoRoot, relPath), 'utf8');

const compose = read('docker-compose.yml');
const dockerfile = read('docker/Dockerfile');
const dockerignore = read('.dockerignore');
const hasBash = spawnSync('bash', ['--version'], { encoding: 'utf8' }).status === 0;

/** 取顶层 `  <name>:` 服务块（到下一个服务或顶层键为止） */
function serviceBlock(name) {
  const lines = compose.split('\n');
  const start = lines.findIndex((line) => line === `  ${name}:`);
  assert.notEqual(start, -1, `docker-compose.yml 缺少 ${name} 服务`);
  const block = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line) || /^ {2}\S/.test(line)) break;
    block.push(line);
  }
  return block.join('\n');
}

/** 列出 packages/** 下所有工作区包目录（相对仓库根，始终用 /），跳过 node_modules */
function listWorkspacePackageDirs() {
  const results = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(repoRoot, dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const rel = join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (entry.name === 'package.json') results.push(dir.split(sep).join('/'));
    }
  };
  walk('packages');
  return results;
}

/** 在沙箱里以 --source-only 加载 start-dev.sh，然后调用 setup_storage（redis 二进制用 stub 顶替） */
function runSetupStorage({ env = {}, envFile = '' } = {}) {
  const sandbox = mkdtempSync(join(tmpdir(), 'relay-external-redis-'));
  try {
    mkdirSync(join(sandbox, 'scripts'));
    cpSync(join(repoRoot, 'scripts/start-dev.sh'), join(sandbox, 'scripts/start-dev.sh'));
    const overrides = join(repoRoot, 'scripts/download-source-overrides.sh');
    if (existsSync(overrides)) cpSync(overrides, join(sandbox, 'scripts/download-source-overrides.sh'));
    if (envFile) writeFileSync(join(sandbox, '.env'), envFile, 'utf8');

    return spawnSync(
      'bash',
      [
        '-c',
        [
          'set -e',
          'source scripts/start-dev.sh --source-only >/dev/null 2>&1',
          'trap - EXIT INT TERM',
          'exec 3>&1',
          'redis-cli() { return 1; }',
          // 脚本调用 redis-server 时会重定向 stdout/stderr，所以标记走 fd 3
          'redis-server() { echo "LAUNCHED_LOCAL_REDIS_SERVER" >&3; return 1; }',
          'setup_storage',
          'printf "REDIS_URL=%s" "$REDIS_URL"',
        ].join('\n'),
      ],
      {
        cwd: sandbox,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH ?? '',
          HOME: join(sandbox, 'home'),
          TERM: 'xterm-256color',
          ...env,
        },
      },
    );
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

test('redis service maps host 6399 to the container, has a healthcheck and persists data', () => {
  const redis = serviceBlock('redis');

  assert.match(redis, /image: redis:/);
  assert.match(redis, /"127\.0\.0\.1:\$\{REDIS_PORT:-6399\}:6379"/);
  assert.match(redis, /test: \["CMD", "redis-cli", "ping"\]/);
  assert.match(redis, /- redis-data:\/data/);
  assert.match(compose, /^volumes:\n  redis-data:/m);
});

test('relay service waits for a healthy redis and points REDIS_URL at it', () => {
  const relay = serviceBlock('relay');

  assert.match(relay, /condition: service_healthy/);
  assert.match(relay, /OFFICE_CLAW_EXTERNAL_REDIS: "1"/);
  assert.match(relay, /API_SERVER_HOST: 0\.0\.0\.0/);

  const redisUrl = relay.match(/^\s+REDIS_URL: (\S+)$/m)?.[1];
  assert.ok(redisUrl, 'relay 服务需要显式设置 REDIS_URL');
  assert.ok(/^rediss?:\/\//.test(redisUrl), `REDIS_URL=${redisUrl}`);
  const host = new URL(redisUrl).hostname;
  assert.notEqual(host, 'localhost', 'REDIS_URL 不能指向 localhost，容器里的 localhost 不是 redis 服务');
  assert.notEqual(host, '127.0.0.1', 'REDIS_URL 不能指向 127.0.0.1，容器里的 localhost 不是 redis 服务');
});

test('relay service publishes frontend 3003 and API 3004 following .env port names', () => {
  const relay = serviceBlock('relay');

  assert.match(relay, /"\$\{FRONTEND_PORT:-3003\}:\$\{FRONTEND_PORT:-3003\}"/);
  assert.match(relay, /"\$\{API_SERVER_PORT:-3004\}:\$\{API_SERVER_PORT:-3004\}"|127\.0\.0\.1:\$\{API_SERVER_PORT:-3004\}:\$\{API_SERVER_PORT:-3004\}"/);
  assert.match(relay, /dockerfile: docker\/Dockerfile/);
});

test('relay service mounts the working tree but keeps node_modules in an anonymous volume', () => {
  const relay = serviceBlock('relay');

  assert.match(relay, /^ {6}- \.:\/app$/m);
  assert.match(relay, /^ {6}- \/app\/node_modules$/m);
});

test('every workspace package that depends on another workspace package keeps its own node_modules volume', () => {
  // pnpm 把工作区包之间的依赖以符号链接放进各包自己的 node_modules/@openjiuwen/，
  // 源码挂载后这些目录会被宿主机遮住，必须和根 node_modules 一样用匿名卷保留。
  const relay = serviceBlock('relay');
  const missing = listWorkspacePackageDirs().filter((dir) => {
    const pkg = JSON.parse(read(`${dir}/package.json`));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
    return deps.some((name) => name.startsWith('@openjiuwen/relay-')) && !relay.includes(`- /app/${dir}/node_modules\n`);
  });

  assert.deepEqual(missing, [], `compose 缺少这些工作区包的 node_modules 匿名卷: ${missing.join(', ')}`);
});

test('image is Node 20 + pnpm, builds, starts with pnpm start:direct and never bakes in .env', () => {
  assert.match(dockerfile, /^FROM node:20/m);
  assert.match(dockerfile, /pnpm install --frozen-lockfile/);
  assert.match(dockerfile, /^CMD \["sh", "-c", "pnpm build && exec pnpm start:direct --quick"\]$/m);
  assert.doesNotMatch(dockerfile, /^COPY\s+.*\b\.env\b/m);

  for (const pattern of ['node_modules', '.git', '.env', '.env.*']) {
    assert.match(dockerignore, new RegExp(`^${pattern.replaceAll('.', '\\.')}$`, 'm'), `.dockerignore 缺少 ${pattern}`);
  }
});

test(
  'start-dev.sh uses the external REDIS_URL when OFFICE_CLAW_EXTERNAL_REDIS=1 and never launches redis-server',
  { skip: !hasBash && 'bash not available' },
  () => {
    const result = runSetupStorage({
      env: { OFFICE_CLAW_EXTERNAL_REDIS: '1', REDIS_URL: 'redis://redis:6379' },
      // 模拟 dev 脚本自动启用的本机地址：不能覆盖进程环境里的外部 REDIS_URL
      envFile: 'REDIS_PORT=6399\nREDIS_URL=redis://localhost:6399\n',
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /使用外部 Redis \(redis:\/\/redis:6379\)/);
    assert.doesNotMatch(result.stdout, /LAUNCHED_LOCAL_REDIS_SERVER/);
    assert.match(result.stdout, /REDIS_URL=redis:\/\/redis:6379$/);
  },
);

test(
  'start-dev.sh still manages a local Redis when the flag is off, even if REDIS_URL is set',
  { skip: !hasBash && 'bash not available' },
  () => {
    const result = runSetupStorage({ env: { REDIS_URL: 'redis://redis:6379' } });

    assert.equal(result.status, 1, 'without the flag the legacy fail-closed path must stay in charge');
    assert.doesNotMatch(result.stdout, /使用外部 Redis/);
    assert.match(result.stdout, /LAUNCHED_LOCAL_REDIS_SERVER/);
  },
);

test(
  'start-dev.sh fails closed when OFFICE_CLAW_EXTERNAL_REDIS=1 has no REDIS_URL',
  { skip: !hasBash && 'bash not available' },
  () => {
    const result = runSetupStorage({ env: { OFFICE_CLAW_EXTERNAL_REDIS: '1' }, envFile: 'REDIS_PORT=6399\n' });

    assert.equal(result.status, 1);
    assert.match(result.stdout, /需要同时设置 REDIS_URL/);
  },
);

test(
  'start-dev.sh redacts credentials when printing an external REDIS_URL',
  { skip: !hasBash && 'bash not available' },
  () => {
    const result = runSetupStorage({
      env: { OFFICE_CLAW_EXTERNAL_REDIS: '1', REDIS_URL: 'redis://:s3cret-pw@redis:6379' },
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const displayLine = result.stdout.split('\n').find((line) => line.includes('使用外部 Redis'));
    assert.ok(displayLine, result.stdout);
    assert.match(displayLine, /redis:\/\/\*\*\*@redis:6379/);
    assert.doesNotMatch(displayLine, /s3cret-pw/);
    // 传给 API 的仍是没有脱敏的原始地址
    assert.match(result.stdout, /REDIS_URL=redis:\/\/:s3cret-pw@redis:6379$/);
  },
);
