#
# Copyright (C) Huawei Technologies Co., Ltd. 2026. All rights reserved.
#

# 开发镜像：安装依赖、构建，再用仓库自带的 pnpm start:direct 启动。
# 与根目录的 docker-compose.yml 配合使用，Redis 由 compose 里的 redis 服务提供。
FROM node:20-alpine

# pnpm 版本跟随 package.json 的 packageManager 字段
COPY package.json /tmp/package.json
RUN node -p "'pnpm@' + require('/tmp/package.json').packageManager.split('@')[1]" | xargs npm install -g

# bash: 启动脚本需要；python3/make/g++: node-pty、better-sqlite3 等原生依赖的编译工具链。
# lsof/psmisc(fuser): start-dev.sh 用真正的 lsof/fuser 探测端口占用，busybox 自带的同名 applet
# 不支持 -i :port / -n tcp，会把所有进程误判成端口占用并杀掉，apk 会用真正的实现替换它们。
RUN apk add --no-cache bash python3 make g++ lsof psmisc

WORKDIR /app

# 以 root 运行：源码通过 bind mount 挂进来并在容器内构建，固定成某个 uid 会在 uid 不一致的 Linux 宿主机上
# 没有权限写 dist；这是开发镜像，不用于部署。
# pnpm install 会执行工作区各包的 prepare 脚本（如 packages/shared 的 tsc），需要完整源码，
# 所以先拷贝整个仓库（.dockerignore 已排除 node_modules、dist、.env、.git）。
COPY . .

# puppeteer 只用于截图导出（可选功能，缺失时自动禁用），不在镜像里下载 Chromium；
# onnxruntime-node 的 postinstall 会从 GitHub 拉几百 MB 的 CUDA 二进制，开发容器没有 GPU，跳过。
# 官方 node 镜像自带头文件，node-gyp 直接用，不必再从 nodejs.org 下载。
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    ONNXRUNTIME_NODE_INSTALL_CUDA=skip \
    npm_config_nodedir=/usr/local
RUN pnpm install --frozen-lockfile

RUN pnpm build

EXPOSE 3003 3004

# 等价于 README 快速开始里的 "pnpm build && pnpm start"：
#   1) 根级 pnpm build 按拓扑顺序产出所有 dist。必须先做这一步：packages/api 自己的 build 脚本会先编
#      relay-core 再编 relay-api-server-contracts，而 core 的类型依赖 contracts 的 dist，在干净源码树上单独跑会失败；
#   2) start:direct --quick 复用这些产物启动（vite preview + API）。--quick 只跳过重复构建，不改变启动模式。
# Redis 走 compose 注入的 REDIS_URL；OFFICE_CLAW_EXTERNAL_REDIS=1 让启动脚本不再拉本地 redis-server。
CMD ["sh", "-c", "pnpm build && exec pnpm start:direct --quick"]
