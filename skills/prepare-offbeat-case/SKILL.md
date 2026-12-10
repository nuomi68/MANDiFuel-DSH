---
name: prepare-offbeat-case
description: 用户要求建立或修改 OFFBEAT 算例、设置载荷历史、材料、几何、边界或空间采样配置时使用；没有源算例时从本地卡片选择参考并评估适用性。交付独立输入与回读，后续求解使用 execute-offbeat-case，多工况研究接入共享 Study。
---

# 准备请求的输入

启动器已经准备受支持环境。先加载所需技能。已有源算例时，直接读取与请求有关的输入卡、被引用的数据和执行配方；不检查安装、动态库或源码目录。本技能只做输入卡准备。只读输入卡、使用说明与必要数据，调用现成编辑器和生成器；禁止查看或修改它们及求解器的实现。使用说明不足时记录缺口，不打开源码兜底。

## `prepare` 类的必经工作流

只要求选型、建模或改输入时命中本类；单算例和研究任务也可调用本技能完成其准备阶段。其他未覆盖任务不继承本工作流。

1. **选源**：复用用户指定且适用的源；没有源时通过下述联合检索入口检索并评估。按题面与源确认基本模型适用性；未覆盖的可选语法与组合允许在一般流程中依据运行反馈补足。
2. **隔离**：在任务工作区复制完整输入，处理软链并保存源路径及沿用假设；已有独立目标直接复用有效证据。
3. **绑定**：定位真实输入所有者和物理依赖；采用公共编辑接口，仅具体语法或能力缺口使用局部代码。
4. **批量修改与回读**：把已确定编辑放在同一脚本，首项回读成功后复用绑定；失败时停止依赖修改，不重复已成功回读。
5. **交接**：目标路径、变更清单、回读和未解决项齐全才完成准备。纯准备任务到此结束；请求求解时将同一目标交给 Execute，研究则提供 `prepare(point)` 给 Study。

以下各节提供每步的具体接口。用户只要求其中一段时，复用已有阶段，不为了走流程重做前置步骤。

## 瞬态算例的默认时间分辨率

用户未指定时间步长或步数时，从实际起算时刻到目标时刻至少安排 20 个求解步。以区间长度除以 20 作为步长上限；已有更细步长继续沿用，自适应步进也需限制最大步长。保留原有时间单位、终点和载荷变化时刻。准备记录注明起止时间、步长策略及预计步数。

默认的历程写出按物理过程设计。先估计一步所需字段的体积和可用存储。预算容许时用 writeControl timeStep、writeInterval 1 记录所有推进步；需要节省资源时，按最快的物理变化、载荷转换和事件时刻安排写出，并为所求量设逐步探针或积分历史。保存计划和依据随独立算例保留。在新算例开算前回读最终生效的输入（包括生成脚本可能覆盖的设置），用总时长和写出间隔估算可见帧数；如果这个计划无法分辨升降段或关键事件，先调整再求解。

瞬态任务需要查看历程时，按用户要求的时间范围、步数或具体时刻安排场文件写出。用户指定推进步数且未另定输出频率时，为每个要求查看的推进时刻保留所需物理场，初态单列。若用户指定了单独的输出频率、只看终态或有存储预算，按相应目标安排。自适应求解可在相邻输出时刻之间采用多个内部步。回读实际起算时刻、终点、时间单位、writeControl、writeInterval、purgeWrite 和所需字段的写出设置，确认保留的时刻能覆盖本次展示目标。

固定参数研究共用一份改卡配方时，先在首个目标核实输入键存在性和生成后的回读，再扩展到全部网格或变体。用 `set_foam_entry(..., create=True)` 表示有意新增已确认有效的字典键。

## 软件能力表先定位

改卡前按本次意图查[当前安装能力表](references/software-capabilities.md)，可在一次调用中查询多个相关选择器、参数和依赖。已核实的关闭方式与别名直接采用；不能把 none 当通用关闭值。源输入已满足要求时保留，每项修改对应用户要求或必要依赖，不为整理格式截断时间表。

本次改动涉及模型选择器、热边界或时间载荷时，在批量准备脚本末调用 `software_capabilities.check_case(case, source=source)` 并保存准备记录；同一输入已有记录就复用，纯结果提取不做此检查。处理检查结果时：已知错误先修正，未收录/未核实项不等于任务不能执行。接口通过不证明全部物理正确，仍用运行反馈修复未知问题。查询和检查不读实现、不检查安装、不启动求解器。Execute复用该记录，不再把全表变成逐项探索清单。

## 已验证契约优先

请求包含 Cs 常扩散系数且源为单 UO2 区、单 `FpDiffusion` 时，必须使用[参数计划入口](references/parameter-plan.md)，不要重新搜索可疑键名或手写改卡脚本。入口把模型门槛、真实参数绑定、批量修改、回读、已有准备复用和实际场核对固化；任务给定的时间、温度等仍由请求提供。检查不匹配就回到本技能的一般输入工作流，按源、局部说明和运行反馈绑定；专用入口不适用本身不构成停止任务的理由。

## 选择源并隔离目标

用户指定 `source-case/` 时沿用它。需要选源时，调用宿主工具 `mandifuel_retrieve`，例如 `{"query":"球对称空心球壳在内外恒压下的径向位移和环向应力","case_limit":5,"experience_limit":3}`。概括题面已知条件，保留会改变模型选择的限定词。仅提交选源短句，原始文件留在工作区。

读取 `retrievers.case_rag.output` 的 `mode`、`query_mapping.mapped_labels`、`fusion` 和候选的 `score_components`，核对候选的几何、材料、边界条件、求解能力和排除条件。自动映射标签和检索排名都需要与题面对照。到配置的只读源库确认实际输入，记录选用路径及理由。独立读取 `retrievers.experience_rag.output.results` 的适用背景、条目 ID 和用途。某侧失败时说明缺口，保留成功一侧的证据。

要求离线或语义服务不可用且需要继续选型时，可以在任务 shell 显式运行以下本地检索。按本题替换英文关键词和词表标签，在选源记录标明 `mode=local`。

```bash
python3 "$MANDIFUEL_PLUGIN_ROOT/rag/experience/dual_query.py" --case-mode local --query '球壳内外恒压 hollow spherical shell pressure' --labels-json '{"geometry":["1D_spherical"],"driving_condition":["constant_pressure"]}' --case-limit 5 --experience-limit 3 --compact
```

在工作区复制源输入树，默认目标为 `case/`。`0/`、`constant/`、`system/` 与算例根目录模型文件一起保留。复制时处理相对软链；不要修改源库。区分用户要求的变更和沿用的参考假设。确有必要工程信息缺失时再询问。

## 按变更一次读取

同一响应批量读取下表相关项；文件已有上下文时复用。不要先列目录再逐项猜，也不要把每行都执行。

| 本题变更 | 首批读取 | 通常直接保留 |
|---|---|---|
| 只改终点、步长、ASCII 或续算路径 | `system/controlDict`、`constant/solverDict` 的选择器和时间载荷、`Allrun` 或现有运行配方；仅沿其中必要引用补读 | `0/T`、`0/D`、`0/gapGas`、材料、网格、`fvSchemes`、`fvSolution`、`rodDict`、`input_settings.txt` |
| 改尺寸 | 对应生成器参数、相关材料冷态尺寸、执行配方；监测点确需随几何移动时加读其定义 | 其他模型开关、离散和收敛配置 |
| 改温度、功率或压力 | 对应场边界或载荷表、引用该表的输入、时间范围、执行配方 | 不受该载荷影响的初场和几何 |
| 只提取已有结果 | 不在本技能重新准备；交 Extract 使用现有结果根 | 全部源输入 |

复制时保留整套输入及根目录模型文件。未请求改变的输入不因“检查完整性”而重新阅读、归一化或改写。一个文件的多项变更和跨文件物理依赖一次准备；公共编辑器返回的回读直接作为证据。

## 解析输入绑定

从[输入绑定表](references/input-bindings.md)的对应项定位实际输入所有者，沿所选模型、`#include` 和 `file` 引用查找定义文件。已知的独立输入可在同一响应中批量读取。单纯载荷变化复用现有几何；半径、直径、厚度或间隙变化同时检查材料冷态尺寸等物理依赖。

| 几何来源或变更 | 应读参考 |
|---|---|
| `rodDict`、`rod3Ddict.json` 或 `sphereDict` 管理的尺寸 | [生成器尺寸](references/radial-geometry.md) |
| 无生成器的显式径向坐标，或另行请求的保留坐标 | [径向坐标映射](references/radial-coordinate-map.md) |
| 箱体尺寸、网格宽度 | [箱体缩放](references/box-geometry.md) |
| 扇区角度或 UNV 节点 | [角度映射](references/sector-geometry.md) |
| 现有结构不能表达请求的新燃料棒 | [几何构建](references/geometry-construction.md) |

## 优先使用现成编辑接口

OpenFOAM 中已有字典项使用公共编辑器：

```bash
python3 "$MANDIFUEL_PLUGIN_ROOT/skills/prepare-offbeat-case/scripts/foam_edit.py" --case ./case --file system/controlDict --entry startFrom --set startTime
python3 "$MANDIFUEL_PLUGIN_ROOT/skills/prepare-offbeat-case/scripts/foam_edit.py" --case ./case --file constant/solverDict --entry heatSourceOptions/lhgr --set '(0 18000 18000)'
```

`--entry` 是文件内部的字典路径，不重复文件名，例如 `startFrom`，不是 `controlDict/startFrom`。多行值使用 `--set-file`；不传设置选项时仅回读。包含文件在其定义处编辑，避免展开无关宏。

Python 批量编辑使用以下接口；返回记录已经包含原生回读的 `value`，无需查看辅助程序源码或再调用一次读取：

```python
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(os.environ['MANDIFUEL_PLUGIN_ROOT']) /
                       'skills/prepare-offbeat-case/scripts'))
from foam_edit import get_foam_entry, set_foam_entry

case = Path('case')
edits = [set_foam_entry(case, 'system/controlDict', 'endTime', '100'),
         set_foam_entry(case, 'system/controlDict', 'deltaT', '1')]
# 每项为 {'file': ..., 'entry': ..., 'value': 回读字符串}。
# 只读：get_foam_entry(case, file, entry) -> str。
```

示例数值替换为用户要求；路径与条目先按当前输入绑定。坐标操作使用 `geometry_ops.apply`。生成器的 Python 字面量参数、裸列表、新增条目或确需保留原文字节的内容使用有针对性的任务代码。已有接口支持的字典替换不另写正则编辑器；确需替代时记录不支持的语法或格式要求。

将已解析的多项编辑、逐项回读及准备记录放在同一脚本调用中。首项请求修改成功后再复用绑定，同一文件顺序写入，前置失败时停止其依赖项。原生返回已包含回读，无矛盾时不再逐项读一遍。

## 运行反馈触发的输入修复

执行阶段发现可修复输入错误时，复用已有源选择、用户参数和准备脚本，只定位错误关联项与依赖，批量修复并回读，交给 Execute 在新尝试目录重新求解。旧失败证据保留；新鲜初态或续算检查点从可信输入取得。默认不设启动次数上限，流程见[输入恢复](../execute-offbeat-case/references/input-recovery.md)。不能只因没有现成契约或此前失败次数而提前交付。

## 准备交付

交付目标路径、变更清单、原生回读或任务局部修改后的精度一致回读，以及沿用的参考设置。几何返回的 `validation.status == 'passed'` 只证明该操作覆盖的变更。发生差异时只回到对应绑定。

已有生成器且执行配方会调用它时，参数修改即完成对应准备；只有用户要求网格字典交付时提前生成字典。预处理由执行配方负责，避免多处重复生成网格。多工况把同一绑定封装为 `prepare(point)`，由 Study 传入各点和独立目标，加载 Orchestrate 与 Conduct 完成配置和执行。
