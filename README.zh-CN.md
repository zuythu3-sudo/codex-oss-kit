# codex-oss-kit

[English](README.md) | [简体中文](README.zh-CN.md)

[![CI](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

在新贡献者复制安装命令之前，先检查文档里的脚本和路径。这个工具包还能检查开源仓库配置，并让 Codex 在本地起草 Issue 回复、PR 评审意见和发布说明。

**[在线试用](https://zuythu3-sudo.github.io/codex-oss-kit/?lang=zh) · [真实案例](examples/reports/docs-drift.md) · [在 GitHub Actions 中使用](#github-action)**

## 直接检查你的仓库

在你维护的仓库根目录运行下面这条命令。需要 Node.js 18+ 和 npm。检查器会下载到 npm 缓存，核对 README.md、CONTRIBUTING.md、AGENTS.md 和 README.zh-CN.md 等翻译版本。不会修改项目文件，无需 Codex 账号或 API 密钥。

```sh
npx --yes --package=github:zuythu3-sudo/codex-oss-kit#ee5b19f4d609d51c059b96a6c17929c460f8e7b4 docs-drift . --require-checks --guides --lang zh
```

报告按文件列出结果。以 [ReproPack](https://github.com/zuythu3-sudo/repropack/tree/179ed79e35bea01c152f5137c6d457952c274ff9) 为例，README 只演示最终用户的用法，[AGENTS.md](https://github.com/zuythu3-sudo/repropack/blob/179ed79e35bea01c152f5137c6d457952c274ff9/AGENTS.md#L26-L30) 有 5 处可核对的脚本调用，[CONTRIBUTING.md](https://github.com/zuythu3-sudo/repropack/blob/179ed79e35bea01c152f5137c6d457952c274ff9/CONTRIBUTING.md#L27-L30) 有 4 处。任意文档出现缺失脚本，或所有文档合计没有可检查的项目命令时，都会返回退出码 1。

只检查 README 时删掉 `--guides`，指定单份文档时将它替换为 `--file docs/guide.md`。

## 试用示例

在[浏览器检查器](https://zuythu3-sudo.github.io/codex-oss-kit/?lang=zh)试试第 6 行的修改建议，可以撤销，也可以复制修正后的 README。输入公开 GitHub 仓库地址后选择一份文档，浏览器会用最多两份 package.json 核对包脚本。打开本地文件时，文件内容不会上传。

[![浏览器发现 web 包缺少 build 脚本，并给出修改建议](https://zuythu3-sudo.github.io/codex-oss-kit/preview.png)](https://zuythu3-sudo.github.io/codex-oss-kit/?lang=zh)

在本仓库根目录运行下方命令。需要 Node.js 18+ 和 npm，无需安装依赖或提供 API 密钥。

```sh
npm run demo
```

根目录下有 `build` 脚本，但文档让读者先进入 `web`，那里对应的脚本叫 `bundle`。演示依次检查[有误的文档](examples/docs-drift/README.md#L13)和[修正后的文档](examples/docs-drift/fixed.md#L13)，不会执行其中的命令。

```text
[失败] README.md:13 [web] npm run build — package.json 没有 scripts.build
[通过] fixed.md:13 [web] npm run bundle — package.json 中存在 scripts.bundle
```

第一条失败符合预期。两次结果都符合预期时，演示返回成功。示例只包含检查所需的包配置，省略了网页应用和打包工具。

## 从工具包目录检查指定文档

在工具包根目录运行以下命令。把 `.` 换成你拥有或有权维护的仓库路径。

```sh
node .agents/skills/docs-drift/scripts/docs-drift.mjs . --require-checks --lang zh
node .agents/skills/docs-drift/scripts/docs-drift.mjs . --file README.zh-CN.md --json
```

- 默认检查根目录的 README。用 `--file` 指定一份 Markdown 文档，路径相对于仓库根目录。查看 `--json` 输出的 `findings` 数组，标为 `kind: "ignored"` 的项包含行号、工作目录和跳过原因 `detail`。
- `--guides` 只读取根目录中匹配的文档。翻译文件使用两字母语言代码，可附加地区或文字标记。JSON 中 `guides[].summary` 给出各文件统计，`findings[].file` 给出每条结果的文件名。
- 如果 `npx` 后面是当前包的准确名称，命令行版会核对明确的 `bin` 入口文件。其他包、指定版本和可能尚未构建的产物会跳过。它不会检查 npm 发布状态或运行入口程序。
- 如果文档写了 `npm ci && cd web && npm run build`，检查器会查找 `web/package.json` 中的 `build`。支持简单的 `&&` 命令链和反斜杠续行，保留原始行号。每个代码块从仓库根目录开始。
- 在 CI 中使用 `--require-checks`，文档中没有可检查的项目命令时会返回失败。仅安装依赖或成功切换目录不算。省略该参数时，空检查会提示并返回成功。JSON 中可查看 `summary.projectCommands` 和 `summary.ignored`。
- 目录不存在时只报告一次错误。动态路径、仓库外路径或新克隆的项目会让检查器跳过当前块的后续命令。请查看忽略数量，尤其要留意检查数为零的结果。
- 遇到 `--workspace` 和 `--prefix` 等包选择参数时会跳过检查。可以用明确的 `cd` 指定目录。静态检查无法判断命令运行结果，也不能解释任意 Shell 程序。

在一次[数据库指南修复复测](examples/reports/docs-drift.md)中，检查器找到了第 260 行引用的缺失脚本。更正包配置后，同样的 8 项检查全部通过。

## 维护技能

修改安装指南时，可以请 Codex 使用 `$docs-drift`，逐项列出文件、行号和不匹配的命令，给出最小修改并复查。脚本也可单独运行。向 GitHub 发布内容前请先审阅草稿。

| Skill | 做什么 | 类型 |
| --- | --- | --- |
| `$oss-ready` | 检查许可证、README、安全政策、`AGENTS.md`、模板、skill、git 活动 | 本地脚本 |
| `$docs-drift` | 核对 README 命令是否还和仓库一致 | 本地脚本 |
| `$issue-triage` | 起草标签和第一句回复 | 只起草 |
| `$pr-first-pass` | 总结 PR 并列出风险 | 只起草 |
| `$release-notes` | 根据 git 历史起草 changelog | 只起草 |
| `$bootstrap-kit` | 把 skill 装进你拥有的另一个仓库 | 本地脚本 |

## 检查工具包本身

```bash
npm run check
```

中文或英文报告：

```bash
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --lang zh
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --lang en
```

`--lang` 可以是 `en` 或 `zh`。不写则跟随 `LANG` / `LC_ALL`。JSON 始终是英文。

oss-ready 每项检查都有权重（合计 100）。报告末尾给出得分和等级，每个未通过项都附一条具体修复建议和它值多少分。可用 `--min-score 80` 在 CI 里设门槛。

示例报告：

- [English](examples/sample-oss-ready.en.txt)
- [中文](examples/sample-oss-ready.zh.txt)

## 装进另一个仓库

只需要一个检查器时，可从当前 main 分支把 [docs-drift](.agents/skills/docs-drift) 或 [oss-ready](.agents/skills/oss-ready) 整个文件夹复制到项目的 `.agents/skills/` 下。两者均可用 Node.js 18+ 离线运行。

安装全部五个维护技能时，请在你拥有或有权维护的目标仓库根目录中运行。第一条命令预览变更，第二条写入文件。

```bash
npx --yes github:zuythu3-sudo/codex-oss-kit#ee5b19f4d609d51c059b96a6c17929c460f8e7b4 . --dry-run --lang zh
npx --yes github:zuythu3-sudo/codex-oss-kit#ee5b19f4d609d51c059b96a6c17929c460f8e7b4 . --lang zh
```

已有 `AGENTS.md` 和 skill 目录默认不动。安装器拒绝把工具包装进它自己。

## GitHub Action

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
  with:
    fetch-depth: 0
    persist-credentials: false
- uses: zuythu3-sudo/codex-oss-kit@ee5b19f4d609d51c059b96a6c17929c460f8e7b4
  with:
    checks: all
    lang: zh
    docs-guides: 'true'
    require-checks: 'true'
```

上例会检查根目录中的多份指南。指定单份文档时，把 `docs-guides` 替换为 `docs-file: docs/guide.md`。两项都不填时只检查 README。可直接复制[完整工作流](examples/maintainer-check.yml)。

示例要求至少检查一条项目命令。如果文档没有本地命令，可删除 `require-checks`。旧版 v0.5.0 不支持此参数，也会漏掉安装命令之后用 `&&` 连接的脚本。

不调用模型 API。报告出现在 Actions 摘要里。

## 范围

- 本地只读检查和草稿文本
- 只用于你拥有或有权维护的仓库
- GitHub 评论、标签和发版仍由人确认

## 可查验的使用记录

- [本仓库的 CI](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml) 在 Ubuntu 和 Windows 上运行测试。
- 同一维护者的另一个仓库 [ReproPack](https://github.com/zuythu3-sudo/repropack/blob/179ed79e35bea01c152f5137c6d457952c274ff9/.github/workflows/ci.yml#L62-L75) 使用 v0.3.3 执行检查并输出中文报告。[查看运行记录](https://github.com/zuythu3-sudo/repropack/actions/runs/31704417657/job/94461250382)。

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md) 或 [CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)。

## 许可

[MIT](LICENSE)
