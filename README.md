# xcpc · rating

**在线站点：<https://heimaom.cn/>**

面向 XCPC（ICPC / CCPC / 省赛）**个人选手**的积分与赛事数据站。从 [algoux/srk-collection](https://github.com/algoux/srk-collection) 的官方榜单出发，按时间顺序逐场回放，为每位选手计算可横向比较的积分，生成纯静态网页展示榜单、比赛、选手档案、题型十三维雷达面板等数据。

## 核心特点

- 按规范化的 `姓名@学校` 识别选手，**个人积分**直接采用 `blend-v2` 的预测分。
- **选手榜**只统计正式参赛，排除打星队和无提交队伍后重排名次。单场比赛结果仍可查看打星队的原始成绩。
- **赛前预测**按比赛日冻结个人分，汇总为队伍分并预测排名。
- **题型十三维面板**跟踪每位选手在 13 种题型上的能力分布。

## 快速开始

### 环境准备

```bash
# 克隆仓库（含数据 submodule）
git clone --recurse-submodules https://github.com/Hei-MaoM/xcpcrating.git
cd xcpcrating

# 如已克隆但缺少 submodule
git submodule update --init --depth 1

# Python 环境（需要 Python 3.10+）
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt -e .
```

### 数据导出与预览

```bash
# 1. 导出前端数据（从历史榜单回放计算积分）
python -m xcpc_rating.export_web \
  --data vendor/srk-collection/official \
  --out web/.snapshot

# 2. 启动前端预览
cd web
npm install
npm run dev

# 浏览器访问 http://localhost:5173
```

### 生产构建

```bash
# 构建前端静态文件
cd web
npm run build
npm run verify:data

# 产物位于 web/dist/，可直接部署到任何静态托管服务
```

## 一键更新脚本

使用 `scripts/update_data.sh` 自动完成数据更新、回测、导出和构建：

```bash
bash scripts/update_data.sh            # 完整流程
bash scripts/update_data.sh --no-build # 跳过前端构建
```

## 项目结构

```
xcpcrating/
├── src/xcpc_rating/           # Python 后端（评分引擎、数据导出）
│   ├── engines/              # 评分算法实现
│   ├── model.py              # 数据模型（Contest、Team、Member）
│   ├── loader.py             # 榜单数据加载
│   ├── export_web.py         # 前端数据契约导出
│   └── cli.py                # 命令行工具
├── web/                       # 前端（React + TypeScript + Vite）
│   ├── src/
│   │   ├── pages/            # 页面（榜单、比赛、选手、规则）
│   │   └── lib/              # 数据加载、搜索、可视化
│   └── public/data/          # 导出的 JSON 数据
├── vendor/srk-collection/     # 数据源（git submodule）
├── predictions/               # 赛前预测参赛名单
├── tests/                     # 单元测试
└── scripts/                   # 辅助脚本
```

## 选手评分（blend-v2）

正式参赛榜使用 BlendRating v2.0 的[冻结参数](src/xcpc_rating/engines/blend_v2.json)，按时间顺序回放一次，维护基础期望、个人历史和学校先验。

### 榜单与赛前预测

- **榜单**以最新比赛日的次日零点（北京时间）为计算时点，只纳入在此之前开赛的比赛。
- **赛前预测**按北京时间划分比赛日。同日所有场次统一冻结赛前分，只使用当日零点前开赛的比赛记录。
- **队伍分**按归一化 LSE400 计算，即 `400 × log10(mean(10^(R_i / 400)))`。只取已有个人分 R 的队员，按未舍入的队伍分降序排名。全队缺分时不参与预测排名。

### 个人分 R

模型结合历史分 H（18 个特征）、近期状态分 F 和补充分 C（52 个特征，含解题、队友和赛场强度）。三项各保留两位小数，再分两步合成。`Q(x)` 表示 Python 的 `round(x, 2)`。

```text
主分 = Q(0.43 × H + 0.57 × F)
R    = Q(0.93 × 主分 + 0.07 × C)
```

精确复现时，按 `1 - 0.57` 和 `1 - 0.07` 取上式中的 0.43 和 0.93，以保留模型的浮点精度。

即使本人没有新比赛，历史表现的时间衰减或同校队伍的新成绩也可能改变 R。

### 内部基础期望 E

基础期望 E 从 1400 起步，作为计算 R 的输入。引擎按归一化 LSE400 聚合队员的 E，用 Elo 期望名次和实际名次反解队伍表现分 P，再逐人更新 E。

- 个人调整为 `k × (P − E)`，其中 `k = min(0.85, 0.4 × w × (1 + 0.6 × 0.5^t))`，`t` 为此前实际更新 E 的场次。
- 实际名次达到或优于按赛前 E 预测的名次时，个人调整最低为 0。全场统一平移后，调整总和等于净注入额，个人 E 仍可能下降。

| 比赛级别 | 权重 w | 净注入额 | 更新 E 的条件 |
| --- | ---: | ---: | --- |
| 决赛 | 1.5 | 20000 | 无门槛 |
| 区域赛（含网络预选赛） | 1.3 | 15000 | 无门槛 |
| 邀请赛 | 0.8 | 10000 | 赛前 E < 2000 |
| 省赛 | 0.7 | 0 | 赛前 E < 1800 |

即使赛前 E 达到门槛，模型仍会记录该场表现，因此 R 可能变化。整场标记为 `unrated` 时只记录出场，不更新 E 或表现历史。

### 选手模型的学校先验

选手模型汇总同校各队的历史表现，按赛事级别加权，时间权重每 500 天减半。主分保留学校先验，补充分 C 中的学校特征再乘以 `exp(-n/5)`，其中 `n` 为个人历史表现记录数。

## 学校榜

学校榜只用历史比赛成绩，不使用学校当前名单或选手积分，与选手模型的学校先验独立计算。

每场从有队员名单且有提交的正式队中，选出**各校名次最好的一队**。符合条件的学校不足两所或比赛作废时，整场跳过。

- **校排**按各校最佳队的名次在学校间重排，并列时按 1、2、2、4 排名。
- **单场表现分**由最佳队在全场的队排计算，与选手 v2 共用同一表现尺度。全场有提交的正式队共 `N` 支，其中 `a` 支排在该队之前，`b` 支与它并列（含本队）。`Φ⁻¹` 为标准正态分布的分位数函数。

```text
z = Φ⁻¹(1 − (a + b / 2) / N)
s = 中心 + 尺度 × z
单场表现分 = 1500 + 300 × s
```

| 档位 | 中心 | 尺度 | 档位权重 |
| --- | ---: | ---: | ---: |
| 网络预选赛 `online` | 0 | 1 | 1 |
| 区域赛 `regional` | 0.8 | 0.85 | 1.3 |
| 决赛 `final` | 1.6 | 0.75 | 1.5 |
| 邀请赛 `invitational` | 0.25 | 0.85 | 0.7 |
| 省赛 `provincial` | −0.1 | 0.85 | 0.6 |

区域赛中比赛 ID 含 `preliminary` 的场次按网络预选赛计算。

### 按赛季汇总学校评分

每个赛季从北京时间 8 月 1 日起至次年 7 月 31 日止。以**该校最近一场计分比赛所在赛季**为基准，`k` 表示每场比赛与基准赛季相差的赛季数。

```text
w = 档位权重 × (0.1 + 0.9 × 0.5^k)
学校 Rating = 1500 + 300 × Σ(w × s) / (0.35 + Σw)
```

同赛季的比赛保留原档位权重的 100%，相差一个赛季保留 55%，相差两个赛季保留 32.5%。**10% 的下限只适用于原档位权重**，单场比赛在最终评分中的占比仍取决于总权重。

学校初始分为 1500，先验权重为 0.35。没有新计分比赛时，即使跨赛季，评分也保持不变。各校独立更新，分数变化之和不要求为零。

详细规则见网站的「积分规则」页。

## 数据来源

- 主数据源：[algoux/srk-collection](https://github.com/algoux/srk-collection)（官方榜单）
- 收录范围：ICPC、CCPC、省赛三类官方比赛
- 同场去重：同一物理比赛的双榜只保留一份（网络预选赛除外）

## 技术栈

**后端**
- Python 3.10+，使用 numpy 和 pytest
- 选手评分使用 `blend-v2`，队伍预测使用归一化 LSE400。

**前端**
- React 18 + TypeScript
- Vite 构建工具
- ECharts 数据可视化
- Web Worker 处理大数据集

**部署**
- GitHub Pages（静态托管）
- 纯前端方案，无服务器依赖

## 开发与贡献

### 运行测试

```bash
# Python 单元测试
pytest

# 回测验证（时间序一致性检查）
python -m xcpc_rating validate --data vendor/srk-collection/official
```

### 添加赛前预测

在 `predictions/` 目录创建 `<contest-slug>.json`，格式参考现有文件。

### 数据契约

### 前端数据快照

本地使用 Node 22.12+。`npm run dev` 和 `npm run build` 优先读取 `web/.snapshot/`。没有本地导出时会读取仓库已有的 `web/public/data/`。设置 `XCPC_DATA_DIR` 可指定一份完整导出，路径相对于 `web/`，也支持绝对路径。更换数据后重新启动开发服务。`public/preview-data/` 不会自动覆盖正式数据。

- `src/xcpc_rating/export_web.py` 导出正式榜、带全局名次的维度榜、三位选手分片、学校数据、比赛和搜索与走势原始数据。学校分片仍使用两位。
- `web/snapshot.ts` 生成首页摘要、搜索索引、近十场走势、比赛分页和紧凑题库，并把内容版本写入 `data/manifest.json`。构建支持仓库中的旧快照，不修改输入文件。
- `web/src/lib/requests.ts` 按版本请求数据，合并并发请求并限制各类缓存大小。`npm run verify:data` 校验 `dist/` 中的数据，校验失败会阻止 Pages 上传。

## 许可证

MIT License

## 致谢

- 数据源：[algoux/srk-collection](https://github.com/algoux/srk-collection)
- 评分算法灵感：Codeforces rating system

---

**技术文档**：详见 `docs/` 目录  
**问题反馈**：[GitHub Issues](https://github.com/Hei-MaoM/xcpcrating/issues)