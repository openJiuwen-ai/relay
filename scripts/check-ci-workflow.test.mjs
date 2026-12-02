import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const workflowPath = join(repoRoot, '.gitcode', 'workflows', 'ci.yml');

// pnpm subcommands that are not package.json scripts
const PNPM_BUILTINS = new Set(['install', 'add', 'run', 'exec', 'dlx', 'store', 'publish', 'pack']);

function readScripts(dir) {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts ?? {};
}

// package name → { dir, scripts }, for `pnpm --filter <name>` lookups
function readWorkspacePackages() {
  const packagesDir = join(repoRoot, 'packages');
  const packages = new Map();
  const addPackage = (dir) => {
    if (!existsSync(join(dir, 'package.json'))) return;
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    packages.set(manifest.name, { dir, scripts: manifest.scripts ?? {} });
  };
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    addPackage(join(packagesDir, entry.name));
    for (const nested of readdirSync(join(packagesDir, entry.name), { withFileTypes: true })) {
      if (nested.isDirectory()) addPackage(join(packagesDir, entry.name, nested.name));
    }
  }
  return packages;
}

const rootPackage = { dir: repoRoot, scripts: readScripts(repoRoot) };
const workspacePackages = readWorkspacePackages();

// `pnpm [-r] [--filter <pkg>...] [run] <script>` inside a shell command
function parsePnpmCalls(command) {
  const calls = [];
  for (const segment of command.split(/&&|\|\||;|\n/)) {
    const tokens = segment.trim().split(/\s+/);
    const index = tokens.indexOf('pnpm');
    if (index === -1) continue;
    const args = tokens.slice(index + 1);
    const filters = [];
    while (args[0]?.startsWith('-')) {
      const flag = args.shift();
      if (flag === '--filter' || flag === '-F') filters.push(args.shift());
    }
    if (args[0] === 'run') args.shift();
    if (args[0]) calls.push({ filters, name: args[0] });
  }
  return calls;
}

// Follows pnpm script calls through package.json files and checks that every
// script exists and that the file it points at (`node|bash <path>`) is present.
function assertScriptCallsResolve(command, pkg = rootPackage, seen = new Set()) {
  for (const { filters, name } of parsePnpmCalls(command)) {
    if (PNPM_BUILTINS.has(name)) continue;
    const targets = filters.length > 0 ? filters.map((f) => workspacePackages.get(f)) : [pkg];
    for (const target of targets) {
      const owner = filters.join(', ') || 'the root package';
      assert.ok(target?.scripts[name], `"${name}" is not a script of ${owner}`);
      const key = `${target.dir}::${name}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const body = target.scripts[name];
      for (const [, file] of body.matchAll(/\b(?:node|bash)\s+(?:--test\s+)?(\S+)/g)) {
        if (file.startsWith('-') || file.startsWith('$')) continue;
        assert.ok(
          existsSync(join(target.dir, file)),
          `"${name}" points to a missing file: ${file}`,
        );
      }
      assertScriptCallsResolve(body, target, seen);
    }
  }
}

function readRunCommands(workflow) {
  const commands = [];
  for (const line of workflow.split('\n')) {
    const match = line.match(/^\s*(?:- )?run:\s*(.*)$/);
    if (!match) continue;
    assert.ok(
      match[1] && match[1] !== '|' && match[1] !== '>',
      'keep run: commands on a single line',
    );
    commands.push(match[1].replace(/^['"]|['"]$/g, ''));
  }
  return commands;
}

test('ci workflow exists and triggers on push / pull request targeting main', () => {
  assert.ok(existsSync(workflowPath), '.gitcode/workflows/ci.yml is missing');
  const workflow = readFileSync(workflowPath, 'utf8');
  assert.match(workflow, /\n\s*push:\s*\n\s*branches:\s*\n\s*-\s*main\s*\n/);
  assert.match(workflow, /\n\s*pull_request:\s*\n\s*branches:\s*\n\s*-\s*main\s*\n/);
});

test('ci workflow follows GitCode Action conventions', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  assert.doesNotMatch(workflow, /ubuntu-latest/);
  assert.doesNotMatch(workflow, /uses:\s*[\w.-]+\/[\w./-]+@/);
  assert.match(workflow, /uses:\s*checkout\b/);
  assert.match(workflow, /uses:\s*setup-node\b/);
});

test('every script called by the ci workflow resolves to an existing entry', () => {
  const commands = readRunCommands(readFileSync(workflowPath, 'utf8'));
  assert.ok(commands.length > 0, 'ci workflow has no run steps');
  for (const command of commands) {
    assertScriptCallsResolve(command);
  }
});
