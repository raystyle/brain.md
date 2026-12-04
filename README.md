<div align="center">

<img src="web/public/brainmdlogo.png" alt="brain.md" width="120" />

# brain.md(中文版 · herdr 维护 fork)

**本地优先的第二大脑——给你,也给你的 AI agent。**

[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue.svg)](LICENSE)
[![Runtime: Bun](https://img.shields.io/badge/runtime-Bun-black.svg)](https://bun.com)
[![MCP: streamable-http](https://img.shields.io/badge/MCP-streamable--http-7c3aed.svg)](docs/mcp.md)
[![上游](https://img.shields.io/badge/fork-mi4uu%2Fbrain.md-8957e5.svg)](https://github.com/mi4uu/brain.md)

</div>

> **本仓库是 [mi4uu/brain.md](https://github.com/mi4uu/brain.md) 的 fork**,由 raystyle/herdr 生态维护。
> 上游原版 README 见 [README.en.md](README.en.md)(保留原文,便于跟随上游合并)。

---

## 本 fork 的修改(修复与二开清单)

对照上游 `main`,本 fork 增补与修复:

| 项 | 类型 | 说明 |
|---|---|---|
| `delete_note` MCP 工具 | **二开** | 删除笔记到 vault 内部回收站(`.brain/trash/<时间戳>/…`),可由 owner 恢复;返回回收站路径;缺笔记报 `NOT_FOUND` |
| `move_note` MCP 工具 | **二开** | 移动/重命名笔记,并全形补丁指向它的 wikilink(`[[note]]`、`[[note\|alias]]`、`![[]]` 嵌入、`.md` 后缀、路径限定);目标已存在报 `EXISTS` 不覆盖 |
| `renameNote` 缺源判错修复 | **修复** | 上游移动不存在的笔记时裸抛 `ENOENT`;现在锁内先验源存在性,报 `NOT_FOUND`(HTTP `/api/rename` 面同受益) |
| `mkdir_folder` / `delete_folder` / `list_trash` / `restore_from_trash` MCP 工具 | **二开** | 目录级操作全 MCP 化:建目录(幂等)/删目录树(入回收站,owner 可恢复)/回收站分页清单/恢复到原路径——与 delete/move 同型,薄包装核函数 + 子树权限预检 |
| Docker 部署面 | **二开** | 仓内 `deploy/` 自带 Dockerfile(源码多阶段构建)+ 生产/开发两套 compose;开发形带热加载(compose watch + bun --watch) |

以上修改保持与上游同风格(薄包装核函数、folder-perms 双路径检查、MCP annotations 声明)。**本 fork 独立维护,不向上游发 PR**(用户裁定 2026-12-04)——修改只活在 fork 面,上游演进照常跟随合并。

## 快速开始

```bash
# 开发(热加载)
bun install
bun run dev          # server + web 全栈,改代码即重载

# 测试 / 门禁
bun run test         # server 测试套件
bun run test:web     # web 测试套件
bun run lint         # biome
bun run typecheck    # server + web

# 生产运行
bun run start        # 或编译单二进制:
cd web && bun run build && cd .. && bun scripts/gen-web-assets.ts
bun build --compile --outfile=brainmd server/src/index.ts
```

官方安装器(上游 release 二进制,不含本 fork 修改):

```bash
curl -fsSL https://raw.githubusercontent.com/mi4uu/brain.md/main/install.sh | bash
```

## 它是什么

**brain.md** 是本地优先的 Markdown 知识库:你的笔记就是一个纯 `.md` 文件夹,同时内建

- **实时编辑器 + 预览**(CodeMirror 6,Obsidian 兼容语法:wikilink、嵌入、callout、数学、mermaid、任务列表、frontmatter)
- **MCP server**(streamable HTTP,同端口 26 个工具 + 2 个资源)——Claude Code / Claude Desktop / Cursor 等 agent 可读、搜、查、写你的笔记
- **语义检索(RAG)**:内置纯 JS 向量存储,默认 `bge-small-en-v1.5` 本地 WASM ONNX,可选 Ollama / LM Studio / OpenAI
- **按文件夹的 agent 权限**:`{read, write}` 逐夹设置,`Journal/Private/` 可以对 agent 隐身
- **git 自动提交审计**:每次保存都落 git,归因到人或 agent
- **零厂商锁定**:vault 就是文件夹,VSCode / Obsidian / `cat` 都能直接打开

## MCP 工具面(26 工具)

读面:`read_note` `list_notes` `search_notes` `query_notes`(Base 查询)`get_backlinks` `graph_view` `list_tags` `get_tasks` `find_related` `find_similar_tasks` `semantic_outline` `context_for_query` `find_orphans` `weekly_digest` `compare_notes` `current_datetime`

写面:

| 工具 | 注解 | 说明 |
|---|---|---|
| `write_note` | destructive | 建或覆写(`base_revision` 冲突检查,`create_only`) |
| `append_note` | — | 追加一段(空行分隔) |
| `update_properties` | destructive, idempotent | 改 frontmatter(`set`/`unset`) |
| `delete_note` **本 fork** | destructive | 删除入回收站,返回 `trashed` 路径 |
| `move_note` **本 fork** | destructive | 移动/改名 + wikilink 全形补丁,返回补丁清单 |
| `mkdir_folder` **本 fork** | — | 建目录(幂等;write_note 通常已够) |
| `delete_folder` **本 fork** | destructive | 删目录树入回收站(owner 可恢复) |
| `list_trash` **本 fork** | 只读 | 回收站清单(分页) |
| `restore_from_trash` **本 fork** | — | 从回收站恢复到原路径 |

所有工具带 MCP annotations(读写/破坏性/幂等提示),宿主可据此设免确认面;实际访问由 token scope + folder perms 强制。

## Docker 部署(本 fork)

```bash
# 生产:源码多阶段构建,单二进制 + git 的 slim 运行时
docker compose -f deploy/compose.yml up -d --build

# 开发:热加载 —— 改 server 源码,容器内 bun --watch 重载;compose watch 同步源码
docker compose -f deploy/compose.dev.yml watch
```

- `deploy/Dockerfile`:bun 构建阶段(web bundle → gen-web-assets → `bun build --compile`)→ `debian:bookworm-slim` + git 运行时,非 root 用户
- `deploy/compose.yml`:生产形,`./vault:/var/opt/brain` 挂载,3000 端口
- `deploy/compose.dev.yml`:开发形,源码卷挂载 + `develop.watch`(`sync` 源码变更、`rebuild` 依赖变更),容器内跑 `bun run dev`(--watch 即热重载)

环境变量:`ALLOWED_HOSTS`(非回环必须)、可选密码(argon2id,bearer token,HTTP API 与 MCP 同门)、`BRAINMD_TRUST_PROXY`(反代后真实客户端 IP)。

## 与上游同步(fork 维护策略)

- **上游**:[mi4uu/brain.md](https://github.com/mi4uu/brain.md) · **本 fork main 永远跟随 upstream/main**(不直接提交)
- **修改**:一律走 feature 分支 → fork main 合并;commit 保持小而聚焦、与上游风格一致(不向上游发 PR,自持维护)
- **同步**:`git fetch upstream && git merge upstream/main`(merge 而非 rebase,保历史可审计)
- **冲突面控制**:本 fork 只改必要处;README.md(中文)是 fork 自述,上游 README 保存在 README.en.md,不随上游 README 合并冲突
- **版本**:fork 发布 tag 形如 `v0.9.0-ray.1`(上游版本 + fork 序号)

## 许可与署名

AGPL-3.0-or-later(继承上游)。上游作者 [Michał Lipiński](https://lipinski.work/),原项目 [mi4uu/brain.md](https://github.com/mi4uu/brain.md)。fork 修改部分同样以 AGPL 开源。

深入文档(英文,随上游):[MCP](docs/mcp.md) · [Views](docs/views.md) · [README.en.md](README.en.md)
