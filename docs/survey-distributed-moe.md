# 分布式混合专家（MoE）大模型设计方法综述：从语义路由到时空可执行性

> **英文工作标题（候选）**
> - Distributed Mixture-of-Experts for Large Models: A Survey from Semantic Routing to Spatio-Temporal Executability
>
> **文档性质**：调研性综述论文草稿（v1.0，2026-11-10）
> **姊妹文档**：`docs/research-stg-moe-gating.md`（研究计划：时空可达性感知门控 STR-Gate）
> **定位**：本综述以"**路由决策与部署环境的耦合程度**"为主线组织文献，为 STR-Gate 研究提供系统性 Related Work 支撑，同时可作为独立综述投稿。

---

## 摘要

混合专家（Mixture-of-Experts, MoE）通过稀疏激活实现了模型容量与计算成本的解耦，已成为大语言模型（LLM）的主流架构之一。MoE 天然的"专家可分性"使其成为分布式部署的理想载体：专家可以分散在从数据中心 GPU 集群到边缘设备、无人机节点乃至低轨卫星的异构计算体上。然而，现有综述大多聚焦架构与路由算法本身，或将分布式推理视为纯粹的系统问题，缺少一条贯穿"数据中心—边缘—无线—移动集群"全谱系、以**路由决策如何感知部署环境**为主线的系统梳理。本综述提出一个"**环境状态感知光谱**"分类法（L0 纯语义 → L1 瞬时资源状态 → L2 瞬时无线状态 → L3 预测负载 → L4 预测时空可达性），按此主线梳理约 80 项代表性工作：MoE 基础架构与路由算法、数据中心专家并行训练系统、推理服务中的放置/复制/迁移/预取/卸载、协作边缘与无线分布式 MoE（信道感知门控、空中计算、联邦 MoE），以及无人机、车联网、低轨卫星等移动场景下的 LLM 协同推理。分析表明：现有设计的环境感知普遍停留在瞬时状态（L1/L2），"预测驱动"仅出现在数据中心工作负载维度（L3）；在持续移动、间歇连通、能量受限的集群场景中，**路由决策所需的"未来窗口时空可达性"（L4）仍是空白**。我们围绕该空白讨论开放问题与未来方向，包括可达性感知门控、预测不确定性传播、预测驱动的在线降级、跨层联合优化与评测基准缺失。

**关键词**：混合专家；大语言模型；分布式推理；专家并行；边缘智能；无人机集群；可达性感知路由

---

## 1. 引言

### 1.1 背景：MoE 与分布式的天然耦合

MoE 将 Transformer 的前馈块替换为 E 个并行专家网络加一个路由器，每个 token 仅激活 top-k（k≪E）个专家，使总参数量的增长与单 token 计算量解耦：Mixtral 8×7B 总参数 46.7B、激活仅约 13B；DeepSeek-V3 总参数 671B、每 token 激活 37B，计算量约为同规模稠密模型的 5.5% [8][9]。这一稀疏激活特性带来双重分布式红利：**显存分摊**——专家可分散到多个设备，每设备只存专家切片；**算力聚合**——边缘/集群节点各自承载少量专家，聚合起超出发单机能力的模型容量。正因如此，"专家并行"（Expert Parallelism, EP）成为 MoE 分布式训练与推理的标准范式 [1][2][3]：router 通过一对 All-to-All 集合通信将 token 分发到持有相应专家的设备并回收结果。

### 1.2 问题：路由决策与部署环境的脱节

然而，MoE 路由自诞生以来本质上是一个**语义问题**：router 学习 token 与专家的亲和度，回答"谁最懂这个 token"。这一假设在数据中心可靠高速互连（NVLink/InfiniBand）下成立，但在三类部署环境中逐步失效：

1. **存储层次边界**（GPU 显存 ↔ CPU 内存 ↔ NVMe）：专家"可达"意味着权重已在显存，路由触发的是 I/O 而非网络；
2. **无线链路边界**（设备 ↔ 边缘服务器 / 设备 ↔ 设备）：专家"可达"取决于信道质量、干扰与能量；
3. **时空边界**（移动节点）：无人机、车辆、卫星持续运动，"此刻可达"不等于"未来推理窗口内可达"。

一次 MoE 激活是一个多段过程（上行传输→排队→计算→回传→合并），自回归任务要在数百 ms～数 s 内完成几十轮串行激活。环境感知缺失导致的"**选中但传不回、算不完**"失效模式，造成无效通信与算力浪费——这正是移动集群场景的核心痛点。

### 1.3 与已有综述的对比与本文范围

| 已有综述 | 覆盖范围 | 缺口 |
|---|---|---|
| The Evolution of MoE Architectures in LLMs（arXiv:2608.08650）[4] | 按专家粒度/拓扑/路由自由度/负载均衡范围/执行结构五维组织 MoE 架构演进 | 聚焦架构与算法，不覆盖无线/移动部署 |
| Mixture of Experts in LLMs: a comprehensive review（arXiv:2507.11181）[5] | 理论基础、门控路由、层级/稀疏配置、多模态应用 | 同上，部署环境维度缺失 |
| A Survey on LLM Edge-Intelligence（ICOIN'26）[6] | 边缘 LLM 的内存高效架构/推理编排/隐私微调 | 非MoE专题，不涉专家级路由 |
| Distributed Edge Inference for LLMs and DNNs（评估类综述）[7] | 协作推理的切分策略与优化问题分类 | 按层切分组织，MoE 专家维度为覆盖盲区 |

**本文的独特视角**：以"路由决策感知部署环境的程度"为主线（§2 提出 L0–L4 环境感知光谱），沿部署谱系（数据中心 → 边缘 → 无线 → 移动集群）梳理设计方法，最终收敛到尚属空白的 L4 层。检索截至 2026 年 11 月。

---

## 2. 环境感知光谱：本综述的分类法

我们按门控/路由/放置决策所依据的环境状态，将现有工作划分为五级：

| 级别 | 感知内容 | 典型决策 | 代表工作 |
|---|---|---|---|
| **L0 纯语义** | 仅 token–专家亲和度 | top-k 路由 | Switch Transformer [10]、Mixtral [8] |
| **L1 瞬时资源状态** | 负载、显存、队列、算力异构性（同一可靠互连内） | 负载均衡、放置、复制、迁移、预取 | EPLB [11]、MigMoE [12]、ExpertFlow [13]、HAPMoE [14] |
| **L2 瞬时无线状态** | 当前 CSI/SNR/信道质量、缓冲占用 | 信道感知门控、功率控制 | Channel-Aware Gating [15]、Buffer-Constrained Gating [16]、AirMoE 放置 [17] |
| **L3 预测负载** | 预测的未来专家激活/工作负载模式 | 预取、主动缓存、预测驱动放置 | Pre-gated MoE [18]、Director [19]、ProMoE [20] |
| **L4 预测时空可达性** | 预测的未来窗口内节点位置/链路/能量/算力联合可达性 | 时空可执行性约束下的路由与降级 | **（空白——本文姊妹研究 STR-Gate 填补）** |

两点说明：其一，L3 的"预测"对象是**工作负载**（哪些专家会被激活），L4 的预测对象是**执行环境**（专家所在节点未来是否可达/算得完）——二者正交且可组合；其二，L1 内部又可分为存储层次感知（预取/卸载/缓存）与集群拓扑感知（放置/复制/迁移）两个子类，分别对应第 4 节的两条线。

---

## 3. MoE 基础架构与路由算法（L0：语义维度的演进）

### 3.1 路由机制分类

- **Token Choice（TC）**：router 为每个 token 打分选 top-k。GShard [21] 与 Switch Transformer [10]（top-1）确立范式，Mixtral [8]（top-2）成为工业界平衡点。TC 的固有缺陷是负载偏斜：专家获得更多 token → 梯度更丰富 → router 强化记忆 → 路由塌缩，极端时少数专家承担 90% 以上流量，负载变异系数（CV）超过 50% 时集群吞吐暴跌超 70% [22]。
- **Expert Choice（EC）** [23]：反过来由专家选 token，天然负载均衡，但存在 token 丢弃风险，且不适合自回归解码（未来 token 不可见）。
- **软路由/可微路由**：ReMoE [24] 用 ReLU 替代不连续 top-k 实现稠密可微路由；LSH-MoE 基于局部敏感哈希做无参路由 [22]。
- **结构革新**：Oracle-MoE（ICML'25）在受限内存下保持路由局部性 [25]；Union-of-Experts 发现专家内部"路由神经元"可构成能力感知的隐式 router [26]；Multi-View MoE 让多个 router 同时塑造专家计算 [27]；跨熵引导路由显式监督 router 行为 [28]。

### 3.2 负载均衡的三代演进

1. **辅助损失**（Switch/GShard）：`L_aux = α·N·Σ fᵢ·Pᵢ` 惩罚偏载。痛点：α 过大伤害主任务（为均衡强行错配），过小无法根除热点 [22]。
2. **容量因子 + token 丢弃**（Switch）：硬限流，溢出 token 走残差连接。痛点：语义信息不可逆丢失，多跳推理/代码生成中准确率雪崩 [22]。
3. **无辅助损失的偏置均衡**（DeepSeek-V3 [9]）：对路由分数加动态偏置项，纯控制论机制，消除 aux loss 对训练稳定性的干扰。另有自适应专家权重、阈值动态路由（按激活概率阈值自适应调整激活专家数）等后续工作 [29]。

### 3.3 专家粒度与共享专家（DeepSeekMoE 范式）

DeepSeekMoE [30] 的两项设计成为 2024 年后事实标准：**细粒度专家切分**（FGES）——专家从 GShard 时代的几十个增至 256 个微专家，组合自由度指数级提升，专业分工更纯粹；**共享专家隔离**（SEI）——1–2 个常驻共享专家承载通用知识，路由专家专注垂直领域，天然弱化 router 初始化偏置。DeepSeek-V3 采用 sigmoid 亲和度（token 表示与专家质心向量内积）替代 softmax，配合 MLA 注意力压缩 KV 缓存 [9]。Qwen3-MoE、GLM-4.7 MoE Lite、Kimi-K2 等均沿用该范式 [31]。

### 3.4 从稠密到稀疏：Upcycling

从头训练 MoE 成本高昂，Sparse Upcycling [32] 从稠密检查点复制 FFN 初始化全部专家（约 50% 训练成本即可超越原稠密模型）。后续改进针对"专家对称性"（初始权重全同导致分化慢）：Drop-Upcycling 部分重初始化；Cluster-Aware Upcycling（CVPR）按激活语义聚类做截断 SVD 初始化并把 router 初始化为聚类质心 [33]；SPRI（EMNLP'26）用 SVD 分区残差在受限数据下引入受控专家多样性 [34]。Scaling 律研究（ICML'25）给出经验判据：upcycling 收益随稀疏度与激活参数量增加而增加，随沉没成本与模型规模递减 [35]；Skywork-MoE 的经验规则：若 MoE 训练 FLOPs 超过稠密 2 倍则 from-scratch 更优 [36]。

### 3.5 语义路由的实证证据

专家是否真的按语义分化？Probing Semantic Routing（EMNLP'25 Findings）通过词义消歧与语义替换对照实验，在 >100B MoE 上确认了统计显著的语义路由行为 [37]——这为"相似专家替换"类降级策略（语义等价路由）提供了实证基础。

---

## 4. 数据中心分布式 MoE：训练系统（L1 的拓扑子类）

### 4.1 专家并行与多维并行组合

EP 将专家分布到 GPU ranks，核心代价是一对 All-to-All（dispatch + combine）：EP32 + top-2 下 A2A 可占训练步 45%，top-6 下达 60% [38]。主流系统的并行组合策略：

- **DeepSpeed-MoE** [39]：E / E+D / E+Z / E+D+M / E+D+M+P 五种灵活组合，配合 ZeRO-Offload 利用 CPU 内存；提出 Pyramid-Residual MoE（高层专家更细化 + 残差连接）。
- **Megatron-Core MoE** [1]：生产级全组合 EP+DP+TP+PP+SP+CP，支持 DeepSeek-V3（MTP/MLA）、Qwen3-MoE、Mixtral 全系；2025–2026 演进路线包括 HybridEP Flex Dispatcher、FSDP+EP、batch 级 A2A 重叠、FP8 细粒度重计算、router 融合内核。
- **FastMoE / Tutel / MegaBlocks**：FastMoE 提供层级式接口与 Megatron-LM 集成 [40]；Tutel 优化动态路由内核与 All-to-All_v/All-Gather_v 通信（提升被回灌进 DeepSpeed，Fairseq 提速约 40%）[41]；MegaBlocks 面向块稀疏 GPU 内核。
- **国产实践**：Skywork-MoE 提出 Expert Data Parallel（EDP）——专家数较少时 EP 受 GPU 数限制、ETP 千卡低效，EDP 以更简单鲁棒的设计在千卡集群达到 MFU 38%，配合非均匀流水切分再提 10% [36]。

### 4.2 通信优化：让 A2A 不再是瓶颈

- **分层通信**：DeepSeek DeepEP 与 HybridEP 将节点内（NVLink 域）与节点间（IB 域）分发路径分层优化，融合置换与通信、通信-计算重叠 [1][42]；NCCL-EP 进一步改进 [43]。
- **相关性放置削减跨节点流量**：Expert Coupling [38] 发现 router 预训练早期即形成层内/跨层专家共激活模式，将共激活专家对放置在同一节点 + token shuffling 显著降低跨节点 A2A；COBALT [44] 用两阶段专家布局规划器随共激活统计演化自适应调整布局，同时缓解负载不均。
- **计算-通信重叠的极限化**：COMET（MLSys'25）基于数据依赖分析做细粒度重叠 [45]；Weave 在 MoE Megakernel 内做 SM 级动态调度 [46]；UniEP（2026）统一专家并行 MegaKernel [47]；ScMoE（ICML'25）用捷径连接解耦通信与计算 [48]。

### 4.3 内存效率

MoE dispatch 造成瞬态显存尖峰，决定 OOM 边界与最大可训练序列长度。Memory-Efficient Expert Routing [43] 提出环形分发与选择性重计算；Sonar-MoE [49] 将 optimizer-in-backward 引入批处理专家张量，反传中即时更新并释放梯度，任意时刻只保留一层专家梯度（在 OLMoE-1B-7B、Granite-3.1-3B-A800M 上验证）。

### 4.4 异构与自动化并行

HAPMoE（EMNLP'26 Findings）[14] 针对异构加速器集群做 MoE 自动并行规划——现有自动并行要么针对 MoE 架构、要么针对异构集群，二者共存的场景是空白。Vector Institute 的实践报告亦记录了 4×A100 微调 35B 多模态 MoE 时五种分片方案失败的教训 [50]，佐证异构/小规模场景的并行设计远未成熟。

---

## 5. MoE 推理服务：放置、复制、迁移与存储层次（L1）

推理侧的核心矛盾：**静态专家放置 × 动态路由偏斜**。真实服务的流量天然偏向热点专家（如全员都在问代码问题），aux loss 只保证训练时均匀。

### 5.1 放置/复制/迁移（拓扑感知线）

- **EPLB**（DeepSeek）[11]：冗余专家策略——高负载专家复制到空闲 rank，分层/全局两种均衡算法 + group-limited expert routing（同组专家同节点以减少跨节点通信）。已集成进 vLLM（`--enable-eplb`，滑动窗口聚合负载、批间零中断重映射）[51]。
- **Director** [19]：**预测驱动的在线放置**——级联预测器或低比特副本预测请求的专家激活模式，松弛化放置优化器多项式时间达到 (1+ε) 近似比，迁移在计算受限阶段执行实现近零停机。**注意：这是 L3"预测负载"的代表作。**
- **MigMoE**（ICPP'26）[12]：任务感知专家迁移——离线画像各任务类型的路由指纹，生成迁移预算内的 DP 迁移计划，在线请求匹配后切换放置，解决多任务时变负载下静态放置失配。
- **CARE-MoE**（ICPP'26）[52]：边缘设备上以共激活相关性惩罚做离线放置（分散强相关专家避免设备级过载）+ 在线"异构不均衡分数"识别最重/最轻设备做迭代交换 + **语义等价路由**（semantic equivalence routing）以等价专家替代降低 A2A 开销。**这是与"相似专家替换"思想最接近的先例，但其动机是有线边缘的负载均衡。**
- 其他：PROBE（前瞻预测 + 动态复制，协同平衡计算与通信）、CRAFT（内存预算内的细粒度复制，发现朴素复制常过度复制）、UltraEP（机架级精确负载实时均衡）、HCRMap（3.5D 封装芯片的热点专家驻留映射）[53]；"Balance Activated Experts, Not Tokens"（arXiv:2512.09277）指出显存受限解码阶段应平衡**激活专家**而非 token 分布 [54]。

### 5.2 预取/缓存/卸载（存储层次感知线）

单卡/少卡跑 MoE 的根本约束是显存：全专家常驻不可能，路由逐层动态触发频繁的显存↔内存↔SSD 搬运。

- **预测式预取谱系**：Pre-gated MoE [18] 最早用第 L 层 router 预测 L+1 层激活（L3 起点）；MoE-Infinity 用历史 trace 指导预取；Fate 做跨层预取 router；HOBBIT 预取混合精度专家；APEX（arXiv:2608.11688）指出固定预取预算无法适应层间/输入间预测不确定性差异（70–85% 平均预测精度仍会因个别层持续 miss 而停顿），提出自适应预取预算 [55]。
- **ExpertFlow**（DAC'26）[13]：预测性专家缓存 + 动态 token 调度——轻量预测器提前预取，实时纠错保证命中率；token 跨批重排最小化每批激活专家数。单卡显存节省 93.72%，速度提升 2–10×。ProMoE [20] 用中间结果主动预测后续专家使用，消除被动 cache miss。
- **卸载与异构执行**：INFMoE 贪心卸载序列优化 [56]；AdapMoE（ICCAD'24）自适应门控与管理 [57]；DAOP（DATE'25）按序列级激活模式动态分配 CPU/GPU 并预计算，含优雅降级机制 [58]；OD-MoE 面向无缓存边缘分布式 MoE 的按需加载 [59]；FIRM-MoE（AAAI）细粒度专家分解 + 资源自适应 HEOP [60]；vExpert（2026-11）将 DRAM 卸载从"部分驻留"转向"虚拟化全冗余"，解决分布式推理中 PCIe 拓扑共享下的性能耦合 [61]；CoX-MoE（KAIST）AMX CPU-GPU 协同执行 [62]；MoE-Balance（DAC'26）释放 CPU 算力消除流水气泡 [63]。
- **压缩辅助**：混合专家量化（按专家重要性异构量化）[64]；误差有界有损压缩用于专家参数以降低 PCIe 卸载开销（首个此类尝试，ACM 2026）[65]。

**小结**：本节所有方法的"环境"都是**本机存储层次**，预取/卸载本质是"预测负载 + I/O 时延"的优化——它们与无线场景的"预测可达性"在结构上同构（都是让数据/计算在需要时"就位"），但后者的环境状态更不可控且非己方独占，这是第 6–7 节的主题。

---

## 6. 协作边缘与无线分布式 MoE（L2：信道进入决策）

### 6.1 从层切分到专家分布：协作边缘推理的两代形态

第一代**层切分协作推理**（按层/算子切分）：PipeEdge 按设备算力切流水段 [66]；EdgeShard（IoT-J 2025）联合设备选择与模型划分的 DP 优化，时延降 50%、吞吐翻倍 [67]；Galaxy 细粒度负载切分 + 混合并行；TPI-LLM 在低资源移动设备上服务 70B 级模型 [68]；Jupiter（INFOCOM'25）资源高效的生成式协同推理 [69]；LLMEdger 相位感知并行调度 [70]；LOIP 卸载式流水并行的气泡消除 [71]。这一代的问题：切分静态、以层为单位，无法利用 MoE 的专家稀疏性。

第二代**专家分布式 MoE**：WIDE（Wireless Distributed MoE）架构将专家模块分散到多个边缘设备、由边缘服务器协调 [17]；Pegasus（DAC'26）面向个性化与通信高效的分布式边缘 MoE——边缘节点只能承载少量专家，动态查询语义与本地专家集持续失配，通过个性化专家分配 + 节点内自适应批调度实现 11.8× 时延降低 [72]。

### 6.2 信道感知门控：L2 的代表形态

- **Channel-Aware Gating**（arXiv:2504.00819）[15]：在分布式边缘 MoE 的门控函数中显式注入信道状态，并明确以 UAV-ISAC（无人机作为专家节点协同感知与决策）为应用场景。**这是"语义+瞬时信道质量门控"的原型工作**，但其信道感知是瞬时的，无轨迹/能量/队列的未来预测。
- **Buffer-Constrained Expert Gating**（IEEE）[16]：缓冲约束 + 动态信道 + 异构资源下的 DQN 门控，指出贪心门控无法适应时变拥塞导致样本丢弃与专家利用失衡。仍是瞬时状态驱动的 RL。
- **AirMoE**（arXiv:2608.22932，HKU）[17]：WIDE 的正交多址上行瓶颈（高维专家输出反复上传）出发，用空中计算（AirComp）让多设备专家输出经波形叠加同时聚合；设计推理感知误差度量（基于扰动式逐层敏感度校准）与激活/信道感知的专家放置（重要专家放信道功率代价低的设备）。**这是无线 MoE 的当前天花板工作，但其拓扑假设静态、信道感知停留在放置阶段的功率代价，无移动性。**

### 6.3 空中计算与语义通信：正交的通信侧技术

AirComp 谱系：面向任务的多设备分割推理 AirComp（WCNC'23，收发端联合设计最大化判别度量）[73]；垂直分割推理的 OFDM AirComp [74]；分布式 CNN 原位推理（Wireless Networks 2026，功率受限节点选择 + 定制切分，20dB SNR 下约 80% 精度）[75]。语义通信侧：任务导向语义通信的数模传输框架（IEEE Network 2024）[76]；语义边缘计算统一综述（Computer Networks 2025）[77]；面向 6G 的 token 通信（TokenCom/ET-TokenCom，视觉感知-无线传输-任务推理端到端）[78]。这些技术与 MoE 路由正交，可为无线 MoE 提供聚合/编码原语。

### 6.4 联邦 MoE：训练侧的分布式

FedMoE（arXiv:2402.01350）数据级个性化 + 模型异构 [79]；FedMoE（arXiv:2408.11304）客户端持有异构子 MoE（专家数与参数空间均可不同）[80]；FedEMoE（ICML'26）弹性 MoE 架构，多尺度个性化专家 + 弹性共享专家解耦个性化与泛化 [81]；FedMoDE（计算机应用研究）混合域专家 + 客户端贡献度聚合，按门控概率估计各客户端各领域样本量做同域专家对齐 [82]。联邦 MoE 关注训练聚合，与本文推理路由主题互补，但其中"专家跨客户端对齐"与移动场景的"专家跨节点相似度"可互鉴。

---

## 7. 移动场景：无人机、车联网与低轨卫星（L4 的需求土壤）

移动场景的共同特征：**执行环境（拓扑、链路、能量）在推理窗口内漂移**，L2 的瞬时感知不再够用。

### 7.1 无人机集群

- **Orion**：无人机集群多传感器 LLM 协同边缘推理——长上下文传感器日志导致高 prefill 时延，现有分布式框架负载失衡与流水气泡违反实时任务要求；按层切分（非专家级）解决 [83]。
- **LLM-LCSA**（北理工/中移）：云-边-端层级 MoE 用于集群安全协同，动态威胁-专家关联矩阵 + 资源感知多目标优化；MoE 用于**任务分解**而非跨机专家路由 [84]。
- **ECHO**：动态空地链路上的边云协同无人机推理 [85]；**抗干扰关键帧卸载**（IEEE 2026）：UAV 选关键帧卸载边缘做 LLM 推理，RL 对抗 jamming 丢包 [86]；**LAIN 低空智联网 LLM 卸载**（2026）：边缘节点部署 LLM 的时延/能耗优化 [87]。
- 综述类：LLM-centric agentic AI for UAV swarms 将"间歇连通（intermittent connectivity）"列为核心开放挑战 [88]；隐私保护低空集群边缘推理（NPC'25）[89]；早期 UAV 集群分布式 DNN 混合快速推理（PhyCom 2023）[90]。

**判断**：UAV 集群的 LLM 推理研究刚起步，现有工作停留在"层切分/关键帧卸载"粒度，尚无专家级路由方案；"间歇连通"被反复点名为挑战但无解——这正是 L4 的需求土壤。

### 7.2 车联网

EdgeLLM（INFOCOM'24）车联网边缘 LLM 协同部署 [91]；V2X-LLM（TWC 2025）以 LLM 为协作大脑融合多车异构感知 [92]；LLM-SLM 协同推理的时延-精度权衡（车路边缘，200% 流量浪涌下 5.1% 失败率）[93]；RSU 端 LLM 微调做动态任务卸载决策（输入编码车态/CPU/带宽/电池）[94]；车载边缘智能综述（TCE 2024）[95]。车联网的移动性（RSU 切换、V2V 链路瞬变）与 UAV 同构，是 L4 的第二应用域。

### 7.3 低轨卫星

LEO 协同 LLM 推理（arXiv:2604.04654 / IEEE）：模型切分到多星 + 流水并行重叠激活传输 [96]；OrbitWeaver：星上推理跨断电中断的状态保存与恢复（依赖感知动态恢复规划，在轨 72 小时部署验证，端到端 4.07× 提速）[97]；SpaceVerse（MM'25）星地协同大视觉语言模型 [98]；LEOEdge（JSAC 2025）大星座星地协同 AI 推理平台 [99]；低轨算力星座（北邮学报，通感算智融合）[100]。卫星场景的"接触窗口"（contact window）概念与 UAV 的"链路窗口"在时间结构上同构——**卫星文献已经明确用"窗口"思考可达性，但尚未与模型路由耦合**。

---

## 8. 横向对比与研究发现

### 8.1 代表性工作对比总表

| 工作 | 场景 | 决策对象 | 环境感知级别 | 移动性 | 预测 | 降级机制 |
|---|---|---|---|---|---|---|
| Switch/Mixtral [8][10] | 数据中心 | token→专家 | L0 | ✗ | ✗ | token drop（容量溢出）|
| EPLB [11] | DC 服务 | 专家放置/复制 | L1（负载统计）| ✗ | 滑动窗口均值 | ✗ |
| Director [19] | DC 服务 | 放置（在线）| **L3**（激活预测）| ✗ | ✅ 负载 | 迁移本身 |
| MigMoE [12] | DC 多任务 | 放置迁移 | L1+任务画像 | ✗ | 离线画像 | ✗ |
| CARE-MoE [52] | 有线边缘 | 放置+路由 | L1（相关性）| ✗ | ✗ | **语义等价路由** |
| ExpertFlow [13] | 单卡 | 预取+token 调度 | L1（存储层次）| ✗ | ✅ 路由路径 | 纠错重载 |
| Pre-gated/APEX [18][55] | 单卡/边缘 | 预取预算 | L1/L3 | ✗ | ✅ 下一层激活 | 停顿恢复 |
| AirMoE [17] | 无线边缘 | 聚合+放置 | L2（信道功率代价）| ✗ | ✗ | AirComp 隐式容错 |
| Channel-Aware Gating [15] | 无线边缘/UAV | 门控 | **L2（瞬时 CSI）** | △（场景是 UAV）| ✗ | ✗ |
| Buffer-Constrained Gating [16] | 无线边缘 | 门控 | L2（瞬时，DQN）| ✗ | ✗ | 样本丢弃 |
| Pegasus [72] | 边缘集群 | 专家分配+调度 | L1 | ✗ | ✗ | ✗ |
| Orion/EdgeShard [67][83] | UAV/边缘 | 层切分 | L1 | △ | ✗ | ✗ |
| LEO 协同推理 [96] | 卫星 | 模型切分 | L1 | ✳（接触窗口约束，但未入决策）| ✗ | ✗ |
| **STR-Gate（我们的研究）** | **移动集群** | **门控+降级** | **L4（未来窗口联合可达性）** | **✅** | **✅ 轨迹/能量/队列/链路** | **相似专家替换/跳过/延迟** |

### 8.2 三条研究发现

**发现一：环境感知存在"断层线"。** 从 L0 到 L2 的演进由部署环境驱动（存储边界、无线边界），每跨越一级都需要引入新的状态观测；但从 L2 到 L3/L4 的演进需要引入**预测**，目前预测只发生在"负载"维度（Director、Pre-gated 谱系），"环境"维度的预测（节点未来可达性）完全空白。断层的成因：数据中心没有移动性，不需要环境预测；无线社区有移动性模型（轨迹预测成熟），但 MoE 门控研究刚触及 L2。

**发现二：降级机制的三个先例三种动机。** CARE-MoE 的语义等价路由（动机：通信开销）、DAOP 的优雅降级（动机：显存）、Switch 的 token 丢弃（动机：容量）。移动集群需要第四种：**预测驱动的预先降级**——在链路断开前替换专家，而非失败后重传。语义路由的实证证据（§3.5）与共激活统计的成熟工具（§4.2、§5.1）为"相似专家替换"提供了现成的相似度定义基础。

**发现三：卫星文献提供了"窗口思维"，无人机文献提供了"需求清单"。** LEO 场景的接触窗口调度 [96][99]、OrbitWeaver 的中断恢复 [97] 已经把"时间窗口内的资源可用性"作为一等公民，但停留在任务/模型切分层；UAV 综述反复点名间歇连通与能量约束 [88] 但无模型级方案。两条线索在 MoE 专家路由层的交汇点尚未有人占据。

---

## 9. 开放问题与未来方向

### 9.1 时空可达性感知门控（L4，本文姊妹研究）

把轨迹预测、剩余能量、计算队列与链路质量联合编码为"未来窗口可达性评分"，与语义匹配共同参与门控，并设计可达性骤降时的替换/跳过/延迟降级。关键子问题：预测不确定性的传播与校准（conformal 区间）；状态分发的通信开销（R 表的事件触发更新）；两时间尺度（放置×路由）联合优化。详见 `docs/research-stg-moe-gating.md`。

### 9.2 预测不确定性作为一等设计输入

APEX 已证明固定预测预算在 70–85% 精度下仍会停顿 [55]；L4 场景的轨迹预测误差更大。需要不确定性感知的决策（保守/乐观界分治）、在线校准（可靠性图监控）、以及"预测收益 × 预测质量"的联合评价方法论——预测质量退化时门控应能优雅退化为 L2。

### 9.3 跨层联合优化

运动规划 ↔ 路由的闭环（为保专家可达而绕飞 vs 为任务语义容忍失联）；语义通信（§6.3）与专家路由的结合（传输什么粒度的表示）；AirComp 聚合与可达性门控的结合（不可达专家的输出缺失对叠加聚合的影响）。

### 9.4 评测基准与平台的缺失

数据中心 MoE 有 vLLM/TensorRT-LLM 生态，但"移动集群 × MoE"没有任何公开基准。需要：轨迹-信道-负载联合 trace 数据集（含真实运动模式与信道测量）、无效激活率/期限命中率等任务级指标的标准定义、以及可复现的仿真协议（网络仿真 + MoE 推理联合时步）。这是社区性的基础设施缺口。

### 9.5 安全与鲁棒

UAV 场景的 jamming 已有初步工作 [86]，但针对 MoE 路由的攻击面（诱导热点专家→耗尽特定节点能量；伪造可达性状态→路由劫持）完全未研究。可达性预测器的对抗鲁棒性（输入污染的运动/状态广播）是 L4 特有的新问题。

---

## 10. 结论

MoE 的分布式部署正沿"数据中心 → 边缘 → 无线 → 移动集群"的谱系推进，路由决策对部署环境的感知从无到有、从瞬时到预测。本综述提出的 L0–L4 环境感知光谱揭示了当前的技术断层：负载预测已成熟，环境预测（时空可达性）尚属空白，而无人机集群、车联网与低轨卫星的文献恰好分别提供了需求清单、时间窗口思维与间歇连通挑战。填补 L4——将"选对专家"升级为时空可执行性约束下的匹配——是分布式 MoE 下一步发展的自然方向，也是提升移动智能体集群任务成功率与能效的关键。

---

## 参考文献

> 说明：编号与正文对应；arXiv 编号在检索结果中确认者已标注；其余以"出处+年份"标注以便定位。

**基础架构与路由**
[1] NVIDIA. Mixture of Experts — Megatron Core. NVIDIA 官方文档, 2025–2026. https://docs.nvidia.com/megatron-core/developer-guide/latest/user-guide/features/moe.html
[2] Hugging Face. Expert Parallelism. Transformers 官方文档 v5.17, 2026. https://huggingface.co/docs/transformers/v5.17.0/expert_parallelism
[3] Ultralytics. Expert Parallelism: Scaling MoE Models Across GPUs. 技术词条, 2026. https://www.ultralytics.com/glossary/expert-parallelism
[4] Li J. The Evolution of Mixture-of-Experts Architectures in LLMs: Routing, Topology, Load Balancing, and Expert Parallelism. arXiv:2608.08650, 2026.
[5] Zhang D. et al. Mixture of Experts in Large Language Models: A Comprehensive Review. arXiv:2507.11181, 2025.
[6] Nam S. et al. A Survey on LLM Edge-Intelligence: Recent Advances and Open Challenges. ICOIN 2026.
[7] Uslu et al. Distributed Edge Inference for LLMs and DNNs: An Assessment of Optimization Techniques, Coverage Gaps, and Research Directions. 2026.
[8] Jiang A. et al. Mixtral of Experts. arXiv:2401.04088, 2024.
[9] DeepSeek-AI. DeepSeek-V3 Technical Report. arXiv:2412.19437, 2024.
[10] Fedus W. et al. Switch Transformers: Scaling to Trillion Parameter Models with Simple and Efficient Sparsity. JMLR 2022 (arXiv:2101.03961).
[11] DeepSeek-AI. Expert Parallelism Load Balancer (EPLB). GitHub, 2025. https://github.com/deepseek-ai/EPLB
[12] MigMoE: Task-Aware Expert Migration for Faster and More Balanced Expert-Parallel MoE Inference. ICPP 2026 (ACM DOI: 10.1145/3832810.3832811).
[13] He X. et al. ExpertFlow: Adaptive Expert Scheduling and Memory Coordination for Efficient MoE Inference. DAC 2026 (arXiv:2410.17954).
[14] Fan M. et al. HAPMoE: Heterogeneity-Aware Automatic Parallelism Planning for MoE Models Training. EMNLP 2026 Findings.
[15] Mixture-of-Experts for Distributed Edge Computing with Channel-Aware Gating Function. arXiv:2504.00819, 2025.
[16] Song Q. et al. Buffer-Constrained Expert Gating for Large-Scale MoE Inference in Distributed Edge Systems. IEEE 会议论文, 2026.
[17] Yang H., Wang Z., Huang K. AirMoE: Realizing Over-the-Air Distributed Mixture-of-Experts Inference at the Wireless Edge. arXiv:2608.22932, 2026.
[18] Hwang et al. Pre-gated MoE: An Algorithm-System Co-Design for Fast and Scalable MoE Inference. 2024.
[19] Director: Accelerating Distributed MoE Serving via Online Proactive Expert Placement. IEEE 会议论文, 2026.
[20] Song X. et al. ProMoE: Fast MoE-based LLM Serving using Proactive Caching. 2024.
[21] Lepikhin D. et al. GShard: Scaling Giant Models with Conditional Computation and Automatic Sharding. arXiv:2006.16668, 2020.
[22] 小阮的AI日常. MoE 架构负载均衡与路由. 前沿视野第 09 期, 2026.（技术评论，用于负载失衡量化数据）
[23] Zhou Y. et al. Expert Choice: Training Transformers with Sparse Mixture of Experts. arXiv:2202.09368, 2022.
[24] Wang et al. ReMoE: Fully Differentiable Mixture-of-Expert with ReLU Routing. 2025.
[25] Oracle-MoE: Locality-Preserving Routing in the Oracle Space for Memory-Constrained LLM Inference. ICML 2025.
[26] Wu S. et al. Union-of-Experts: Experts in MoE are Secretly Routers. OpenReview, 2025.
[27] Multi-View MoE: Letting Every Router Shape Expert Computation. arXiv:2610.40577, 2026.
[28] Cross-Entropy Guided Routing in Mixture-of-Experts Large Language Models. arXiv:2609.37751, 2026.
[29] Adaptive-Expert-Weight-Based Load Balance Scheme for Dynamic Routing of MoE. Frontiers in Neurorobotics, 2025.
[30] Dai D. et al. DeepSeekMoE: Towards Ultimate Expert Specialization in Mixture-of-Experts Language Models. arXiv:2401.06066, 2024.
[31] unslothai. Mixture-of-Experts Models（Qwen3-MoE/GLM-4.7 MoE Lite 支持文档）. DeepWiki, 2026.
[32] Komatsuzaki A. et al. Sparse Upcycling: Training Mixture-of-Experts from Dense Checkpoints. ICLR 2023.
[33] Chu S. et al. Enhancing MoE Specialization via Cluster-Aware Upcycling. CVPR 2026 (arXiv:2604.13508).
[34] Shan W. et al. SPRI: SVD-Partitioned Residual Initialization for Data-Constrained MoE Upcycling. EMNLP 2026 (arXiv:2606.16456).
[35] Scaling Laws for Upcycling Mixture-of-Experts Language Models. ICML 2025.
[36] 昆仑万维. Skywork-MoE：开源 2 千亿稀疏大模型. 2024.（含 EDP 与非均匀流水切分设计）
[37] Olson M. L. et al. Probing Semantic Routing in Large Mixture-of-Expert Models. EMNLP 2025 Findings.
[38] Gulhane R., Anthony Q., Millidge B. Expert Coupling in MoE Pretraining: Reducing All-to-All Overhead with Correlated Placement and Token Shuffling. arXiv:2610.09372, 2026.
[39] Microsoft. DeepSpeed MoE 教程. https://www.deepspeed.ai/tutorials/mixture-of-experts/ （Rajesbhandari et al., DeepSpeed-MoE, 2022）
[40] FastMoE: A Fast Mixture-of-Expert Training System. 2021.（arXiv:2103.13276）
[41] Hwang et al. Tutel: Optimized Mixture-of-Experts at Scale. 2022.（Microsoft；All-to-All_v/All-Gather_v 优化）
[42] NVIDIA. Optimizing Communication for MoE Training with Hybrid Expert Parallel. NVIDIA 技术博客, 2025.
[43] Tarafder A. K. et al. Memory-Efficient Expert Routing for Distributed MoE Training. arXiv:2610.07333, 2026.
[44] Zhou J. et al. COBALT: Leveraging Expert Co-Activation for Efficient Distributed MoE Training. arXiv:2609.36959, 2026.
[45] Zhang S. et al. Comet: Fine-Grained Computation-Communication Overlapping for MoE. MLSys 2025.
[46] Huang Z. et al. Weave: Fine-Grained Dynamic SM Scheduling in an MoE Megakernel. 2025.
[47] Zheng S. et al. UniEP: Unified Expert-Parallel MoE MegaKernel for LLM Training. arXiv, 2026.
[48] Cai W. et al. ScMoE: Shortcut-Connected Expert Parallelism for Accelerating MoE. ICML 2025.
[49] Mittal A. et al. Sonar-MoE: In-Backward Expert Updates for Memory-Efficient MoE Training. arXiv:2611.03577, 2026.
[50] ElKady A. et al. MoE: From Sparse Routing to Multimodal Deployment. Vector Institute 博客, 2026-07.
[51] vLLM 0.8: Native Llama 4 MoE Routing Explained（EPLB 集成）. DEV Community, 2025.
[52] CARE-MoE: Correlation-Aware Expert Placement and Semantic Equivalence Routing for MoE LLM Inference on Edge Devices. ICPP 2026 (ACM DOI: 10.1145/3832810.3832869).
[53] HCRMap: Pressure-Aware Hot-Expert Residency Mapping for 3.5D MoE Chiplet Inference. arXiv:2607.11586, 2026.（含 PROBE/CRAFT/UltraEP/GRACE-MoE 综述）
[54] Efficient MoE Serving in the Memory-Bound Regime: Balance Activated Experts, Not Tokens. arXiv:2512.09277, 2025.
[55] APEX: Adaptive Expert Prefetching for Memory-Efficient Edge MoE Inference. arXiv:2608.11688, 2026.
[56] INFMoE: Interaction-Friendly and Nimble MoE for Cloud-Edge Inference. 2022.（含贪心卸载序列）
[57] Zhong S.-Z. et al. AdapMoE: Adaptive Sensitivity-Based Expert Gating and Management for Efficient MoE Inference. ICCAD 2024.
[58] Zhang Y. et al. DAOP: Data-Aware Offloading and Predictive Pre-Calculation for Efficient MoE Inference. DATE 2025.
[59] Wang L. et al. OD-MoE: On-Demand Expert Loading for Cacheless Edge-Distributed MoE Inference. 2025.
[60] FIRM-MoE: Fine-Grained Expert Decomposition for Resource-Adaptive MoE Inference. AAAI 2026.
[61] Wang W. et al. vExpert: Virtualizing Expert Storage for Adaptive Load Balancing in Distributed MoE Inference. arXiv:2611.06057, 2026.
[62] CoX-MoE: Coalesced Expert Execution for High-Throughput MoE Inference with AMX-Enabled CPU-GPU Co-Execution. arXiv:2605.17889, 2026.
[63] MoE-Balance: Unleashing the Full Potential of CPU-GPU Heterogeneity for Efficient MoE Inference. DAC 2026 (ACM DOI: 10.1145/3770743.3803978).
[64] Liu T. et al. Efficient Edge Deployment of MoE Models with Hybrid Expert Quantization. IEEE 期刊, 2026.
[65] Compression Error Sensitivity Analysis for Different Experts in MoE Model Inference. ACM (DOI: 10.1145/3731599.3767377), 2026.
[66] Hu et al. PipeEdge: Pipeline Parallelism for Large-Scale Model Inference on Heterogeneous Edge Devices. Euromicro DSD 2022.
[67] Zhang M. et al. EdgeShard: Efficient LLM Inference via Collaborative Edge Computing. IEEE IoT-J 12(10), 2025 (arXiv:2405.14371).
[68] Li Z. et al. TPI-LLM: Serving 70B-Scale LLMs Efficiently on Low-Resource Mobile Devices. IEEE TSC 2025.
[69] Ye S. et al. Jupiter: Fast and Resource-Efficient Collaborative Inference of Generative LLMs on Edge Devices. INFOCOM 2025.
[70] LLMEdger: Phase-Aware Model Parallelism Scheduler for LLM Inference on Edge. IEEE, 2026.
[71] LOIP: Collaborative LLM Inference with Offloading-Based Pipeline Parallelism on Edge Devices. arXiv:2512.21835, 2026.
[72] Pegasus: Personalized and Communication-Efficient Mixture-of-Experts System for Distributed Edge LLM Inference. DAC 2026 (ACM DOI: 10.1145/3770743.3804242).
[73] Wen D. et al. Task-Oriented Over-the-Air Computation for Multi-Device Edge Split Inference. IEEE WCNC 2023.
[74] Communication-Efficient Vertically Split Inference via Over-the-Air Computation.（华东师大/HKU 合作, IEEE 会议）
[75] Liu Q. et al. Distributed CNN Inference System Based on AirComp. Wireless Networks, 2026 (DOI: 10.1007/s11276-026-04216-1).
[76] Fu Y. et al. Digital-Analog Transmission Framework for Task-Oriented Semantic Communications. IEEE Network 38(6), 2024.
[77] Semantic Edge Computing and Semantic Communications in 6G Networks: A Unifying Survey and Research Challenges. Computer Networks, 2025 (DOI: 10.1016/j.comnet.2025.111531).
[78] Jiang F.-B. et al. Explainable Task-Oriented Token Communication for AI-Native 6G Networks. arXiv:2606.14808, 2026.（含 TokenCom, Sci China Inf Sci 2026）
[79] Yi L. et al. FedMoE: Data-Level Personalization with Mixture of Experts for Model-Heterogeneous Personalized Federated Learning. arXiv:2402.01350, 2024.
[80] Yi L. et al. FedMoE: Personalized Federated Learning via Heterogeneous Mixture of Experts. arXiv:2408.11304, 2024.
[81] Du H. et al. FedEMoE: Improving Personalization on Heterogeneous Federated Learning via Elastic Mixture of Experts Architecture. ICML 2026.
[82] 李如萍等. 基于混合域专家模型与客户端贡献度聚合的联邦学习框架. 计算机应用研究, 2027, 44(2).
[83] Yang T. et al. Orion: A Collaborative Edge Inference Framework for LLMs Processing Multi-Sensor Data in UAV Swarms. 2025/2026.
[84] Song H. et al. LLM-LCSA: LLM for Collaborative Control and Decision Optimization in UAV Cluster Security.（北理工/中国移动研究院）
[85] ECHO: Edge-Cloud Collaborative Inference for UAVs over Dynamic Air-to-Ground Links. IEEE, 2026.
[86] Ye L. et al. LLM Based Edge-Assisted UAV Inference Against Jamming. IEEE, 2026.
[87] Jiang A. et al. LLM Inference Offloading Optimization for UAVs in Low Altitude Intelligent Networking. Wireless Sensor Networks (Springer), 2026.
[88] Emami Y. et al. LLM-Centric Agentic AI for UAV Swarms: System-Level Architecture and Perception-Reasoning Security.（Univ. of Portsmouth）
[89] Chen J. et al. A Privacy-Preserving Edge Inference Framework for Low-Altitude UAV Swarm Intelligence. NPC 2025.
[90] Zhang P. et al. A Hybrid Fast Inference Approach with Distributed Neural Networks for Edge Computing Enabled UAV Swarm. Physical Communication, 2023.
[91] EdgeLLM: Optimizing Large Language Model Inference at the Network Edge for Vehicular Applications. INFOCOM 2024.
[92] V2X-LLM: A Large Language Model Empowered Collaborative Perception Framework for Autonomous Driving. IEEE TWC, 2025.
[93] Zhou Z. et al. Delay-Accuracy Tradeoff Optimization for Collaborative LLM-SLM Inference in Vehicular Edge Computing. 2026.
[94] Trabelsi Z. et al. Dynamic Task Offloading in Vehicular Networks Using LLMs for Adaptive Low Latency Decision Making. Scientific Reports 16:9144, 2026.
[95] Edge Intelligence for Internet of Vehicles: A Survey. IEEE Trans. Consumer Electronics, 2024.
[96] Zhang S. et al. Communication-Efficient Collaborative LLM Inference over LEO Satellite Networks. arXiv:2604.04654, 2026.（另见 IEEE 会议版本：Collaborative LLM Inference over LEO Satellite Networks: Model Splitting and Pipeline Parallelism）
[97] Huang X. et al. OrbitWeaver: Resuming Vision-Language Inference across Onboard Interruptions. arXiv:2610.29183, 2026.
[98] SpaceVerse: A Satellite-Ground Synergistic Large Vision-Language Model System for Earth Observation. ACM MM 2025.
[99] Yao S. et al. LEOEdge: A Satellite-Ground Cooperation Platform for the AI Inference in Large LEO Constellation. IEEE JSAC 43(1), 2025.
[100] 彭木根等. 低轨算力星座：通信感知计算智能深度融合. 北京邮电大学学报, 2026.

---

## 附：综述与姊妹研究的关系

本综述 §8 的对比表与 §9.1 直接支撑 `docs/research-stg-moe-gating.md` 研究计划的 Related Work 与动机章节；§9.2（不确定性）对应研究计划的 C1 风险应对；§9.4（基准缺失）可作为研究计划实验部分的社区贡献点（发布 trace 数据集与评测协议）。投稿策略建议：本综述可投中文核心（计算机学报/通信学报）或 IEEE Communications Surveys & Tutorials 类期刊（需扩为英文并扩充定量对比）；亦可在 STR-Gate 论文投稿前先行 arXiv 占坑。
