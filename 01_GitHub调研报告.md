# 01 GitHub 调研报告

> 调研日期：2026-12-18。星数取自当天的 GitHub 页面。

## 一句话结论

**GitHub 上没有"厉害"的企业 AI 转型诊断开源项目。** 没有哪个项目同时做到高星、成熟、被企业广泛采用。相关项目几乎都是 2026 年新建的个人项目，星数在 0–18 之间，只能借鉴设计思路，不能直接拿来当产品。

真正"厉害"、能直接用的东西在**标准和研究报告**里。其中最有用的是中国互联网协会团标 **T/ISC 0158-2026《人工智能应用水平评价指南》**：它给出了 5 个维度、17 项指标、每项的权重和评分细则，以及 L1–L5 的分数线，可以直接拿来计分。全文已下载到 `参考资料/`。

---

## 1. 怎么查的

- **GitHub 搜索 API**：30 组中英文关键词加 topic 标签（ai-maturity、ai-readiness、maturity-model、ai-strategy、ai-governance、digital-transformation 等），按星数排序，其中 27 组成功返回，共涉及 **384 个仓库**。
- **网页搜索补充**：GitHub 站内搜索不容易找到的小项目和中文项目，用网页搜索补齐。
- **细读**：读了约 20 个候选项目的 README，并逐一核对星数、许可证和创建时间。

---

## 2. 候选项目清单

### A. 中文项目（与我们最接近）

| 项目 | ⭐ | 许可证 | 创建 | 是什么 | 可以借鉴什么 |
|---|---|---|---|---|---|
| [hope138/enterprise-ai-project-assessor](https://github.com/hope138/enterprise-ai-project-assessor) | 18 | MIT | 2026-09 | Agent Skill：用"五道门"（真需求、AI 必要性、技术选型、阶段投入与规模 ROI、运营兜底）判断一个 AI 需求值不值得立项，结论为 GO / VALIDATE-FIRST / NO-GO，并给出证据缺口和最低成本的验证计划 | 单个场景的立项检查（已写进 04 第 6.3 节）；一票否决：致命风险不能被高分抵消 |
| [aluckyghost/enterprise-ai-assessment](https://github.com/aluckyghost/enterprise-ai-assessment) | 0 | Apache-2.0 | 2026-09 | 两个可组合的 Skill：① 项目快检，先问痛点（≤10 题），按四个维度评分（项目价值、AI 契合度、可度量性、负责人就绪度），有 7 条否决规则；② 知识库就绪度专项，覆盖 7 类知识源，判断每个来源该建索引还是实时查询，可本地扫描文档，有 Windows 版程序 | "不知道"不自动算成风险；服务分层（免费自评 → 专家评估 → POC → 企业实施）；知识库专项可作为后续增值服务 |
| [MorrisLu-Taipei/GenAI-Consulting-Methodology-Toolkit](https://github.com/MorrisLu-Taipei/GenAI-Consulting-Methodology-Toolkit) | 17 | Apache-2.0 | 2026-05 | 繁体中文的顾问方法论：L1–L5 成熟度（受控 AI 入口 → 部门知识沉淀为技能 → 跨部门流程自动化 → 自主智能体 → 多智能体团队）、八阶段顾问流程、诊断报告模板、7 个虚构的行业案例；另有面向中小企业的 4 阶段 / 3 个月压缩路径 | 每一级都规定交付物、证据和阶段验收；中小企业压缩路径。**注意**：它的 L1–L5 按工具链定义，和国标口径不同；案例数字由 AI 模拟生成 |
| [shouzi23333-rgb/AI-FDE](https://github.com/shouzi23333-rgb/AI-FDE) | 2 | **无** | 2026-08 | 对话式 Skill：通过访谈找出 3–5 个具体任务，按四层评估（价值、可行性、风险、经济性），给出 A–E 结论，生成 HTML 体检报告；深度模式可以输出需求文档 | 以"具体任务"而不是"整个公司"为评估对象；5 档结论。**没有许可证，只能参考思路，不能复制代码** |
| [oryx123/ai-workflow-skills](https://github.com/oryx123/ai-workflow-skills) | 0 | MIT | 2026-10 | 流程诊断 Skill：把一个真实流程整理成小试点，输出流程图、人工复核点、时间估算和验收方案 | 速赢场景的 POC 说明书模板 |

### B. 成熟度自测与评估工具（英文）

| 项目 | ⭐ | 许可证 | 创建 | 是什么 | 可以借鉴什么 |
|---|---|---|---|---|---|
| [akermaliev/ai-readiness-advisor](https://github.com/akermaliev/ai-readiness-advisor) | 0 | MIT | 2026-10 | 28 题 7 维度自测。规则计分，同样的答案永远得同样的分；任何一题偏弱都会压低该维度的等级；设"闸门"直接标出现在不该做的事；可选用 Claude 生成场景建议，但每条建议都要经代码校验；断网也能出 PDF 报告 | **短板约束、闸门、大模型不参与打分**（已写进 04 第 3 节） |
| [ForOppdrag/oppdrag-ai-maturity](https://github.com/ForOppdrag/oppdrag-ai-maturity) | 0 | Apache-2.0 | 2026-12 | 纯前端网页，32 题 8 维度，雷达图、关键差距提示、JSON 导出；不需要账号，也没有后端 | 方案 A 的技术形态，可以 fork 后改成中文 |
| [gbb-acelerators/ai-maturity-client-kit](https://github.com/gbb-acelerators/ai-maturity-client-kit) | 0 | MIT | 2026-05 | 61 题 9 维度（偏软件研发的 AI 化）。可导入 Microsoft Forms 的数据，生成可审计的 Excel 计分表和 PDF 高管报告；能分析不同受访人的答案差异，并用代码仓库扫描、工具使用数据做证据核验 | 多人作答的差异分析（我们叫"认知落差"）、证据核验、报告生成流程 |
| [eaims/EAIMS](https://github.com/eaims/EAIMS) | 15 | 文档 CC BY 4.0，代码 Apache-2.0 | 2026-08 | 企业 AI 成熟度标准：8 维 30 项能力、206 条要求（其中 80 条关键）、G0–G3 闸门、证据置信度、多评估人机制，附 Python 参考实现 | 证据等级与置信度。最严谨，但也最重，适合给方案 D 的深度评估做参考 |
| [dr-robert-li/org-ai-maturity-assessment](https://github.com/dr-robert-li/org-ai-maturity-assessment) | 3 | 未声明 | 2026-04 | 对齐 MIT CISR 的 30 题评估（每题 0/1/2 分），另有大量落地模板：带止损条件的试点章程、场景分流矩阵、任务拆解工作坊、18 项治理控制（与 NIST、ISO 42001、欧盟 AI 法案对照） | 模板思路。**许可证未声明，引用前需确认** |
| [wswijaya/ai-maturity-assessor](https://github.com/wswijaya/ai-maturity-assessor) | 0 | CC0 | 2026-05 | 命令行访谈智能体：按 6 个维度逐一访谈并打分，最后生成叙述性报告和 30/60/90 天计划；可以切换大模型供应商 | 方案 C 的最小可行架构 |

> 另有几个星数稍高但相关性低的项目：[fitzgeraldsteele/ai-pm-maturity-assessment-skill](https://github.com/fitzgeraldsteele/ai-pm-maturity-assessment-skill)（⭐71，只评产品经理团队，无许可证）、[Gigacore/AI-Maturity-Model](https://github.com/Gigacore/AI-Maturity-Model)（⭐52，只评工程团队）。

### C. 场景发现与价值测算

| 项目 | ⭐ | 许可证 | 是什么 | 可以借鉴什么 |
|---|---|---|---|---|
| [laurenceshan/ai-transformation-workshop](https://github.com/laurenceshan/ai-transformation-workshop) | 3 | MIT | 场景发现工作坊 Skill：先做财务基线，再分五段访谈，用价值 × 可行性评分卡排序，ROI 分保守、预期、乐观三档（以保守档为准），生成可调参数的 HTML 报告和 90 天计划 | **数字只能来自客户**；三档 ROI（已写进 04 第 5 节） |
| [emmayg0722/AoA](https://github.com/emmayg0722/AoA) | 1 | **未声明** | 按 10 个顾问交付阶段组织的 45 个浏览器小工具：成熟度评估、数据就绪度、基础设施审计、组织就绪度、场景发现白板、优先级矩阵、ROI 模型等 | 完整交付流程的工具清单。只参考，不复制 |
| [manuelportugalreis/ai-use-case-prioritizer](https://github.com/manuelportugalreis/ai-use-case-prioritizer) | 0 | MIT | Streamlit 小工具：价值 × 可行性四象限，输出 Markdown 报告 | 场景排序的交互方式 |
| [aws-samples/generative-ai-use-cases](https://github.com/aws-samples/generative-ai-use-cases) | 1,413 | MIT-0 | AWS 官方样例：一套开箱即用的生成式 AI 业务应用（对话、知识库问答、摘要、写作、翻译、智能体等） | 诊断后给客户演示"速赢场景长什么样"；场景库参考。依赖 AWS，在国内使用需要换成国内模型 |

### D. 治理与合规（对应 D7 治理与安全）

| 项目 | ⭐ | 说明 |
|---|---|---|
| [intuitem/ciso-assistant-community](https://github.com/intuitem/ciso-assistant-community) | 4,779 | 开源治理、风险与合规（GRC）平台，内置大量合规框架。方案 D 做深度治理评估时可以当底座（许可证需核实） |
| [Sushegaad/Claude-Skills-Governance-Risk-and-Compliance](https://github.com/Sushegaad/Claude-Skills-Governance-Risk-and-Compliance) | 1,204 | 合规类 Claude Skills，覆盖 ISO 42001、NIST AI RMF、欧盟 AI 法案等，偏海外法规 |
| [EthicalML/awesome-artificial-intelligence-regulation](https://github.com/EthicalML/awesome-artificial-intelligence-regulation) | 1,484 | AI 法规与准则索引 |
| [OWASP/www-project-ai-maturity-assessment](https://github.com/OWASP/www-project-ai-maturity-assessment) | 51 | OWASP AI 成熟度评估（AIMA），基于 SAMM 框架，侧重 AI 安全与负责任使用 |

### E. 高星但不是诊断工具（交付和落地时用得上）

| 项目 | ⭐ | 用途 |
|---|---|---|
| [langgenius/dify](https://github.com/langgenius/dify) | 163,252 | 大模型应用与工作流平台。可以作为方案 C 的快速原型底座，也是诊断后实施速赢场景的常用平台（许可证带附加条件，商用前要读） |
| [n8n-io/n8n](https://github.com/n8n-io/n8n) | 214,489 | 工作流自动化，常用于诊断后落地速赢场景（许可证带附加条件，商用前要读） |
| [brianlee0113/hire-your-mck](https://github.com/brianlee0113/hire-your-mck) | 1,559 | Claude Skill：把研究结论做成咨询风格的 PPT，每页用结论做标题，图表可编辑，每个数字的出处另存在 Excel 底稿里。适合方案 B、C 生成管理层汇报 PPT |
| [surveyjs/survey-library](https://github.com/surveyjs/survey-library) | 4,951 | 开源问卷引擎（MIT）。方案 A 如果自建问卷可以用 |
| [formbricks/formbricks](https://github.com/formbricks/formbricks) | 13,406 | 开源问卷与调研平台（许可证需核实） |
| [nateherkai/AIS-OS](https://github.com/nateherkai/AIS-OS) | 2,033 | 面向个人和小企业的"AI 操作系统"入门包，不是企业诊断。可借鉴的是它的节奏：先访谈，再按证据体检，之后每周补一个短板 |

---

## 3. 比 GitHub 更有价值的：标准与权威框架

| 名称 | 发布方 / 时间 | 核心内容 | 我们怎么用 | 获取情况 |
|---|---|---|---|---|
| **T/ISC 0158-2026《人工智能应用水平评价指南》** | 中国互联网协会；2026-10-28 发布，11-28 实施；起草单位包括联通、中国信通院、联想、中海油、中科院软件所等 | 5 维 17 项、权重、评分细则、L1–L5 分数线（40 / 65 / 80 / 90） | 等级名称和分数线直接采用；问卷第 9 节按它做"国标对标估算" | ✅ 全文已下载 |
| **YD/T 6919-2026《人工智能 基础共性 企业智能化成熟度评估模型》** | 中国信通院牵头；工信部 2026 年第 12 号公告；2026-09-01 实施 | 行业标准，具体维度和等级没能公开获取 | 正式对标、申请政府诊断资质时必须对齐 | ❌ 需购买标准文本 |
| 国家标准《人工智能 企业智能化成熟度评估模型》 | TC28 归口，处于计划或征求意见阶段 | — | 持续跟踪 | — |
| **《上海市制造企业人工智能应用成熟度评估指引（试行）》** | 上海市经信委 | 研发设计、生产制造、供应链管理、经营管理与服务四大环节的 45 个场景，另评"智能要素"和"AI 安全"；L1 辅助感知 → L4 自主优化（据媒体报道） | 做制造业版本时必须对齐；上海已在征集评估服务商 | ❌ 正式文本未公开获取 |
| **《制造业企业人工智能应用指南》** | 工信部等八部门，作为《"人工智能+制造"专项行动实施意见》的附件，2026 年 1 月发布 | 先评估再规划；基础能力、数据集、算力、模型选型、部署、成效评估、安全、组织保障；五类重点场景及其量化指标 | 场景库和路线图的依据 | ✅ 全文已下载 |
| 信通院与联想《中国企业智能化成熟度报告》 | 2022、2023 年 | L1 单点尝试 → L5 创新发展 | 等级对照 | 新闻摘要 |
| 用友与和君《企业 AI 成熟度模型》（EAIMM） | 2026 年 8 月 | L1 岗位提能 → L5 智能创新；6 个评估维度 | 等级对照 | 新闻摘要 |
| MIT CISR 企业 AI 成熟度模型 | 2024 年 12 月 | 4 个阶段；前两个阶段的企业财务表现低于行业平均，后两个阶段明显高于平均 | 向客户说明"从试点到集成是价值拐点" | 摘要 |
| Cisco AI Readiness Index | 2025 年 | 6 个支柱：战略、基础设施、数据、治理、人才、文化 | 维度对照 | 摘要 |
| OpenAI《Identifying and scaling AI use cases》 | 2025 年 | 6 类用例：内容生成、调研、编程、数据分析、构思与策略、自动化 | 工作坊里启发场景 | 摘要 |
| NIST AI RMF、ISO/IEC 42001、GB/T 45081 | — | AI 风险管理与 AI 管理体系 | D7 的最高档对标 | — |

---

## 4. 我们借鉴了什么

| 设计 | 来源 | 写在哪里 |
|---|---|---|
| 规则计分，大模型只负责访谈和写报告 | ai-readiness-advisor、EAIMS、gbb kit | 04 第 0、3 节 |
| 闸门：致命短板直接封顶，高分抵消不了 | ai-readiness-advisor、五道门、EAIMS、aluckyghost | 04 第 3.4 节；05 第 7.2 节 |
| "不知道"不扣分，单独列为信息缺口 | aluckyghost、AI-FDE | 04 第 3.1 节 |
| 先问痛点，再问技术 | aluckyghost | 04 第 0 节；05 开放题 O1 |
| 数字只能来自客户；ROI 分三档，以保守档为准 | ai-transformation-workshop | 04 第 5 节 |
| 结论落到具体场景（立项 / 先验证 / 暂不做） | 五道门、AI-FDE | 04 第 6.3 节 |
| 证据等级与置信度 | EAIMS、gbb kit | 04 第 3.5 节 |
| 多角色作答，找出认知落差 | gbb kit | 05 第 5 节 |
| 免费自评 → 付费专家诊断的服务分层 | aluckyghost | 02 方案对比 |
| 国标等级和分数线 | T/ISC 0158-2026 | 04 第 2 节；05 第 9 节 |

---

## 5. 许可证提醒

- **可以 fork 和改造**：MIT、Apache-2.0、CC0、MIT-0。需要保留原版权声明。
- **CC BY 4.0**：内容可以用，但要署名。
- **没有许可证**（AI-FDE、AoA、fitzgeraldsteele 等）：默认保留所有权利，只能参考思路，不能复制代码或文字。
- **GitHub 识别不出许可证的**（dr-robert-li、EAIMS、ciso-assistant、dify、n8n、formbricks）：需要打开仓库里的 LICENSE 文件逐一确认。dify 和 n8n 的许可证都带商用附加条件。

---

## 6. 这对我们意味着什么

1. **有市场空白。** 中文、对齐国标、面向中小企业、能快速出报告的诊断产品，目前还没有成熟的开源方案。自己做有差异化空间。
2. **不用从零开始。** 诊断方法有成熟框架可以组合，技术形态也有开源样板（纯前端自测、Skill 式访谈、规则计分）。
3. **护城河在内容和案例，不在代码。** 关键是题库、场景库、行业基准数据、报告质量和交付经验，这些都需要从第一批客户开始积累。
