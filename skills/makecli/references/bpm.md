# 配置审批流程

先看 `makecli bpm --help`。下文只适用于已有这组命令、且服务端支持完整创建和版本校验的环境。完整新建只在定义内传表单标识。旧服务提示缺少顶层 entityKey 时停止，先核对服务版本，不补传字段重试。单据发起、办理及详情用 `make-app-approval`。

## 先定位，按需追问

- 核对登录身份、平台环境、应用、Beta 或正式版、表单和流程标识。**查看流程**可读当前配置。**管理流程**可读写草稿、远端校验、发布和启停。权限不足时停止受限操作，不换身份重试。
- 以 Test 的项目管理 Beta 为例。先看返回的实际 `appKey`，用它查询字段。一个表单最多绑定一个流程。名称相似时按表单标识核对，找不到可见候选就停止。已绑定时，先问用户是否编辑已有流程。
- “让负责人审批”同时匹配项目经理和任务负责人时，只问选哪一个。人员重名时确认组织和成员标识。单选、多选人员和直接查找引用人员的 Lookup 可用。普通关联本身不提供目标字段。嵌套 Lookup 不支持。即使目标单选，多条明细也可能取到多人。运行时按关联记录 ID 升序取人并按人员 ID 去重，草稿保留字段引用。

```bash
target=(--context test --app project --appRole beta)
makecli bpm list "${target[@]}" --keyword 项目结项
makecli bpm list "${target[@]}" --unbound
makecli schema --context test --app project_beta_
makecli bpm get close_project "${target[@]}"
```

`bpm list --unbound` 一次列出全部可用表单，不能与 `--keyword`、`--page` 或 `--size` 共用。在返回结果中筛选目标表单。

`makecli schema` 默认返回 JSON，不支持 `--output`。先用表单名定位，再按标识筛选目标字段，避免把整个应用的表结构放入对话。

## 区分抄送配置和飞书通知

- 先看流程版本和启用状态。保存草稿不触发通知，生效版本在相应节点通过时才会处理抄送。查看当前版本和草稿时分别说明。
- 查看 `bpm list` 或 `bpm get` 返回的 `feishuEnabled` 和 `feishuConnectStatus`。`feishuEnabled=false` 或 `NOT_CONNECTED` 表示当前未接入飞书三方审批。`true` 且 `CONNECTED` 仅表示接入成功，不能据此断言任何人已收到消息或通知必定送达。
- 两个字段缺失、矛盾或接入异常时，说明已知状态和待核实项。不要根据抄送人推断渠道，不将接入信息写进流程定义。

## 选一种起点

**修改**　使用新文件名。没有草稿时从当前配置起草。保留导出的 `action`、目标、`bpmKey`、`revision`、`base` 和长 ID 精度。只按节点 key 修改 `definition` 中用户指定的部分，保留条件顺序、连线、字段及操作权限、兜底和已有抄送。

```bash
makecli bpm get close_project "${target[@]}" --from draft --out approval.json
```

**新建**　按实际查询结果替换环境、两个 appKey、表单和字段标识，存为 `approval.json`。流程 key 由服务端生成。下例按任务负责人顺序审批，无人时提示配置异常，节点通过后抄送项目经理。

**字段权限**　新建送审依赖提交节点的可编辑字段。漏配时即使校验通过，发起页也可能没有可填字段。按业务授权逐个确认必填项、流程取人字段及各节点可见范围，保留已有配置。下例允许发起人填写项目名称、任务负责人和项目经理，审批人只读这三项。发布后用发起配置和真实任务详情核对。

```json
{
  "action": "create",
  "context": "test",
  "appRole": "beta",
  "appKey": "project_beta_",
  "name": "项目结项",
  "definition": {
    "type": "Make.BPM",
    "appKey": "project_beta_",
    "entityKey": "project",
    "meta": {"version": "1.0.0"},
    "properties": {
      "flowNodes": [
        {
          "key": "start_submit", "type": "Make.BPM.Start", "name": "提交",
          "fieldPermission": {
            "viewPermission": {"scope": "field", "fields": ["title", "task_owner", "project_manager"]},
            "editPermission": {"scope": "field", "fields": ["title", "task_owner", "project_manager"]}
          }
        },
        {
          "key": "approval_check", "type": "Make.BPM.Approval", "name": "任务验收",
          "approvalMode": "sequential", "actions": ["approve", "reject"],
          "fieldPermission": {
            "viewPermission": {"scope": "field", "fields": ["title", "task_owner", "project_manager"]},
            "editPermission": {"scope": "none"}
          },
          "assignees": [{"type": "Make.BPM.Assignee.FormField", "field": "task_owner", "relation": "SELF"}],
          "fallback": {"type": "Make.BPM.Fallback.Error"},
          "ccSources": [{"type": "Make.BPM.Assignee.FormField", "field": "project_manager", "relation": "SELF"}]
        },
        {"key": "end_done", "type": "Make.BPM.End", "name": "结束"}
      ],
      "sequenceFlows": [
        {"from": "start_submit", "to": "approval_check"},
        {"from": "approval_check", "to": "end_done"}
      ]
    }
  }
}
```

## 把业务角色映射到节点

- 发起人直属上级用 `Make.BPM.Assignee.InitiatorManager`，`level` 为 1。发起人部门负责人用 `Make.BPM.Assignee.InitiatorDepartmentManager`。按表单联系人取人时用 `FormField`，`relation` 可选 `SELF`、`MANAGER`（带 `level`）或 `DEPARTMENT_MANAGER`。
- 固定人员用 `Make.BPM.Assignee.FixedUser`，`userIds` 填已确认的目标租户成员 ID 字符串数组。找不到负责人时转交用 `Make.BPM.Fallback.Transfer` 和 `userIds`。财务、总经理等称谓无法唯一对应成员时先确认，不用当前账号代替。
- 申请人不一定是费用承担人。缺少对应表单、字段或人员映射时先说明缺口，不擅自替换。节点通过抄送用 `ccSources`。整单通过才抄送时，确认所有通过路径都经过同一个最后审批节点，再配置在该节点上。

## 添加条件分支

例如项目名称为“重点项目”时由项目经理复核，其余项目仍由任务负责人验收。在提交节点后插入 `Make.BPM.ExclusiveGateway`，用网关的 `defaultTo` 指向原验收节点 `approval_check`。新增项目经理复核节点，两条路径都到达结束节点。

在 `sequenceFlows` 中将提交连到网关。网关到项目经理的连线带 `condition`（例如 `title == "重点项目"`）和 `priority`（从 1 开始，按先后顺序排列）。不要再为默认分支添加从网关出发的连线。校验通过后核对两条路径和节点字段权限。

金额分级时优先判断大额。例如超过 5 万元要多一级审批，超过 5 千元只需部门审批，默认走财务。以下是两条条件连线，节点和金额字段要换成实际标识。

```json
[
  {"from":"gateway_level","to":"department_high","condition":"total_amount > 50000","priority":1},
  {"from":"gateway_level","to":"department","condition":"total_amount > 5000","priority":2}
]
```

按优先级命中第一条即停止。上例 5,000 元走默认分支，50,000 元走部门审批，50,000.01 元走大额分支。“满 5,000 元”要改为 `total_amount >= 5000`。组合条件如 `total_amount >= 10000 && purchase_type == "office"`，单选值从目标表单选项的 `value` 获取。校验成功后仍要核对业务边界。

## 预览本次修改，保存后复核完整草稿

1. 先运行 `makecli bpm validate "${target[@]}" -f approval.json --diff`。检查退出码、`valid` 和诊断，说明节点、字段与修正建议。只要预览时到此结束。审批方式只用 `any`（或签）、`all`（会签）、`sequential`（顺序）。仅生成 Console 可展示、编辑、回存的结构。遇到部分分支直接结束、其他分支跨范围汇合等无法等价表示的结构，说明差异并停止写入。
2. 用户要求保存时运行 `makecli bpm save "${target[@]}" -f approval.json`。仅存共享草稿。核对 `verified`、实际应用、流程标识、版本和 Console 入口。新建用回读的 `bpmKey` 替换下文的 `close_project`。再次编辑需重新导出。
3. 发布前执行 `makecli bpm get close_project "${target[@]}" --from draft --diff-current`，对比当前已发布版。列出**全部**待生效变化。例如本次改会签、加抄送，而同事之前隐藏了成本字段，三处都要展示。写明目标环境、应用、流程版本、发布即启用以及在途单沿用原版本。
4. **等待用户明确确认**本次完整发布内容。要求配置、保存、只确认部分变化都不能发布。确认后用本次复核结果的原始 `revision` 设置 `REVISION`，执行 `makecli bpm publish close_project "${target[@]}" --revision "$REVISION" --confirm`。核实已启用版本，无需再启用。

**单独启停**　仅按用户指定操作执行 `makecli bpm disable close_project "${target[@]}"` 或 `makecli bpm enable close_project "${target[@]}"`。已发布 V4、草稿 V5 时，只切换 V4，保留 V5 和在途单。只有草稿则提示先发布，不能代发。

## 遇到异常如何继续

退出码非零时查看标准错误 stderr。若标准输出 stdout 有 JSON，同时检查其中的诊断或差异。继续使用原身份、context、应用及 appRole。先告诉用户失败在哪一步、是否写入、下一步能做什么。

- **空列表**只表示当前没有可见匹配项。有关键词时去掉 `--keyword` 查一次即可。已有流程链接就提取标识用 `bpm get <bpmKey>` 核实，不反复换关键词，不据此直接新建。仍为空时核对实际 appKey 和 schema 可见表单。
- **权限不足**。缺少查看流程 `workflow.bpm.read` 时停止查询该流程。仅缺管理流程 `workflow.bpm.write` 或 `canManage=false` 时停止写操作，仍可用普通 `bpm get` 回答查看问题，不带 `--from draft`、`--out`。只在确需修改时提示联系应用管理员。
- **校验失败**。按 `diagnostics` 的 `code`、`path`、`message` 定位。路径只有 `$` 时用消息中的节点和字段标识对照定义与 schema。映射唯一且符合原意才改副本，有歧义先询问。用 `bpm validate -f <文件> --diff` 复查，校验通过不代表已保存。
- **写入核对**。`recovered=true` 且 `verified=true` 表示回读已确认成功，不再提交。更新草稿结果未知或提示“已保存，待核对”时用 `bpm get <bpmKey> --from draft` 对比版本和完整配置。普通查看可能读到已发布版本。读不到或不一致时保留文件，说明哪些信息尚未确认，禁止自动重发。

## 冲突、恢复与迁移

- 新建冲突不转更新。版本冲突保留本地文件，重新导出最新草稿，比对后仅重做用户指定的改动，重新复核和确认。禁止直接替换旧文件的版本依据。
- 新建超时先回读，未拿到 key 时分页查同一应用、精确匹配表单标识、核对完整内容。区分“已保存，待核对”和“保存结果未知”。未核实前禁止重发、覆盖或发布。只汇报必要的目标、版本、结果和原因，不在日志粘贴人员清单和完整配置。
- 跨平台或跨环境时先映射目标表单、字段、人员、条件和权限，按目标环境新建或导出编辑文件。应用发布不复制流程，原在途单留在原平台。满 5,000 元才加签的流程，用 4,999.99 和 5,000 两笔验证路径及整单通过后的抄送时机。无法等价配置时交给用户决定。
