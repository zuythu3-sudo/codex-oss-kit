# codex-oss-kit

[English](README.md) | [简体中文](README.zh-CN.md)

[![CI](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

给开源维护者用的本地 Codex 技能包。

沿用常见的 Codex 仓库布局：`AGENTS.md`、仓库内 skills、可选 GitHub Action。检查在本地跑。未经人确认具体文本，不会发到 GitHub。

## 用来干什么

开源维护是重复劳动：看仓库还像不像在维护、README 命令还对不对、分流 issue、扫一眼 PR、起草 changelog。这个工具包把这些事收成可测试的小流程。

| Skill | 做什么 | 类型 |
| --- | --- | --- |
| `$oss-ready` | 检查许可证、README、安全政策、`AGENTS.md`、模板、skill、git 活动 | 本地脚本 |
| `$docs-drift` | 核对 README 命令是否还和仓库一致 | 本地脚本 |
| `$issue-triage` | 起草标签和第一句回复 | 只起草 |
| `$pr-first-pass` | 总结 PR 并列出风险 | 只起草 |
| `$release-notes` | 根据 git 历史起草 changelog | 只起草 |
| `$bootstrap-kit` | 把 skill 装进你拥有的另一个仓库 | 本地脚本 |

## 快速开始

需要 Node.js 18+。

```bash
npm test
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

只用于你拥有或有权维护的仓库。

```bash
npx --yes github:zuythu3-sudo/codex-oss-kit -- /path/to/your/repo --dry-run --lang zh
npx --yes github:zuythu3-sudo/codex-oss-kit -- /path/to/your/repo --lang zh
```

已有 `AGENTS.md` 和 skill 目录默认不动。安装器拒绝把工具包装进它自己。

## GitHub Action

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0
- uses: zuythu3-sudo/codex-oss-kit@v0.4.0
  with:
    checks: all
    lang: zh
```

不调用模型 API。报告出现在 Actions 摘要里。

## 范围

- 本地只读检查和草稿文本
- 只用于你拥有或有权维护的仓库
- GitHub 评论、标签和发版仍由人确认

## 谁在用

- [zuythu3-sudo/codex-oss-kit](https://github.com/zuythu3-sudo/codex-oss-kit)
- [zuythu3-sudo/repropack](https://github.com/zuythu3-sudo/repropack)

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md) 或 [CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)。

## 许可

[MIT](LICENSE)
