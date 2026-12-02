<div align="center">

# Relay

**Multi-Agent Collaboration Platform — Let AI Teams Work for You**

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-9+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)

[简体中文](README_zh.md) | **English**

</div>

---

## Introduction

Relay is a multi-agent collaboration platform that organizes multiple AI Agents into a real team, enabling collaborative development, code review, and task management through a unified interface.

> **Most frameworks help you call Agents, Relay helps them work together.**

## Quick Start

**Prerequisites:** Node.js 20+, pnpm 9+, Git

```bash
# 1. Clone
git clone https://github.com/openJiuwen-ai/relay.git
cd relay

# 2. Install dependencies
pnpm install

# 3. Build
pnpm build

# 4. Configure
cp .env.example .env
# Edit .env, configure Huawei Cloud MaaS API Key

# 5. Start
pnpm start
```

Open http://localhost:3003 to get started.

## Architecture

Relay is the platform's core engine, built with Python:

**Core Capabilities:**

| Module | Description |
|--------|-------------|
| **Skills System** | Load skill packs on demand (TDD, debugging, review, etc.) |
| **Channels System** | Multi-platform access via Web, Xiaoyi, Feishu, etc. |
| **Memory System** | Session memory, long-term memory, cross-session knowledge persistence |
| **Browser Automation** | Automate web operations, extend Agent capabilities |
| **Task Planning** | Break down complex tasks, auto-orchestrate execution steps |
| **Scheduled Tasks** | Cron-based scheduling, auto-execute planned operations |

**Ecosystem Compatibility:**
- Supports various models on Huawei Cloud MaaS
- Native integration with Xiaoyi Open Platform
- Self-hosted, full data sovereignty

## Features

### Home Interface

<!-- Screenshots to be added: docs/assets/ directory needs home.png, models.png, agents.png, skills.png, channels.png, scheduled-tasks.png, runtime-status.png -->

Multi-agent chat with @mention routing, thread isolation, and rich card replies.

### Model Management

Configure and manage Huawei Cloud MaaS models, support multi-model switching.

### Agent Management

Configure agent roles, skills, and collaboration strategies.

### Skills System

Dynamically load skill packs to extend Agent capabilities on demand.

### Channels Management

Configure multi-channel access including Feishu, Xiaoyi, etc.

### Scheduled Tasks

Create and manage scheduled tasks for automated operations.

### Runtime Status

Real-time monitoring of agent runtime status and resource usage.

## Contributing

Contributions welcome! Please follow this workflow:

1. Fork this repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push branch (`git push origin feature/amazing-feature`)
5. Create Pull Request

### Continuous Integration

Every push to `main` and every pull request targeting `main` runs the pipeline in [`.gitcode/workflows/ci.yml`](.gitcode/workflows/ci.yml):

1. `pnpm check:ci` — static checks that need no local services
2. `pnpm build` — compiles every workspace package
3. `pnpm test:ci` — unit tests that need no local services

Run the same commands locally before opening a pull request:

```bash
pnpm install --frozen-lockfile
pnpm check:ci && pnpm build && pnpm test:ci
```

CI installs dependencies with `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` and `PUPPETEER_SKIP_DOWNLOAD=1`, which skip the CUDA runtime and Chromium downloads; set them too if either download fails on your machine. The full `pnpm check`, `pnpm lint` and `pnpm test` suites, including the Redis-backed API tests (`pnpm test:api:redis`), are not wired into CI yet.

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## License

This project is open-sourced under [Apache License 2.0](LICENSE).

Licensed under the Apache License, Version 2.0. You may not use this file except in compliance with the License.

---

<p align="center">
  <em>Build AI teams, not just Agents.</em>
</p>

This product serves solely as a workflow orchestration tool and does not embed any AI model capabilities. When users integrate AI models for specific business scenarios, they shall bear full responsibility for compliance obligations under the EU AI Act and other relevant regulatory frameworks.
