import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../skills/makecli/' + path, import.meta.url), 'utf8');
const guide = 'references/bpm.md';

test('审批配置从 makecli 路由，单据办理保留原入口', () => {
  const skill = read('SKILL.md');
  assert.match(skill.split('\n').find(line => line.startsWith('description:')), /审批流程/);
  assert.ok(skill.includes(guide));
  assert.match(read(guide), /make-app-approval/);
});

test('预览和发布分开，发布需要复核版本和用户确认', () => {
  const text = read(guide);
  for (const op of ['list', 'get', 'validate', 'save', 'publish', 'enable', 'disable']) {
    assert.ok(text.includes('makecli bpm ' + op), op);
  }
  assert.match(text, /validate .*--diff\b/);
  assert.match(text, /get .*--from draft --diff-current/);
  assert.match(text, /用户明确确认/);
  assert.match(text, /publish .*--revision .*--confirm/);
  assert.match(text, /冲突.*重新/);
  assert.match(text, /超时.*回读/);
  assert.match(text, /跨平台.*映射/);
});

test('新建样例用表单取人，顺序审批通过后抄送经理', () => {
  const file = JSON.parse(read(guide).match(/```json\n([\s\S]+?)\n```/)[1]);
  assert.equal(file.action, 'create');
  assert.equal(file.bpmKey, undefined);
  assert.equal(file.definition.key, undefined);
  assert.equal(file.definition.type, 'Make.BPM');
  assert.equal(file.definition.appKey, file.appKey);
  const { flowNodes, sequenceFlows } = file.definition.properties;
  assert.deepEqual(sequenceFlows, flowNodes.slice(1).map((node, i) => ({ from: flowNodes[i].key, to: node.key })));
  const step = flowNodes[1];
  assert.equal(step.approvalMode, 'sequential');
  assert.equal(step.assignees[0].field, 'task_owner');
  assert.equal(step.ccSources[0].field, 'project_manager');
  assert.equal(step.fallback.type, 'Make.BPM.Fallback.Error');
});

test('结项样例允许发起人填写项目和人员，审批人只能查看这三个字段', () => {
  const file = JSON.parse(read(guide).match(/```json\n([\s\S]+?)\n```/)[1]);
  const [start, approval] = file.definition.properties.flowNodes;
  const scope = { scope: 'field', fields: ['title', 'task_owner', 'project_manager'] };
  assert.deepEqual(start.fieldPermission, { viewPermission: scope, editPermission: scope });
  assert.deepEqual(approval.fieldPermission, { viewPermission: scope, editPermission: { scope: 'none' } });
});

test('排他网关的默认分支只配置在网关上', () => {
  const text = read(guide);
  assert.match(text, /Make\.BPM\.ExclusiveGateway.*defaultTo/);
  assert.match(text, /sequenceFlows.*condition.*priority/);
  assert.match(text, /不要.*默认.*连线/);
});

test('分级审批先匹配大额，区分严格大于和达到阈值，禁止猜测人员', () => {
  const text = read(guide);
  const example = text.match(/金额分级[^\n]*\n\n```json\n([\s\S]+?)\n```/);
  assert.ok(example, '缺少金额分级示例');
  const branches = JSON.parse(example[1]);
  assert.deepEqual(branches.map(edge => [edge.priority, edge.condition]), [
    [1, 'total_amount > 50000'],
    [2, 'total_amount > 5000'],
  ]);
  assert.match(text, /total_amount >= 5000/);
  assert.match(text, /申请人.*费用承担人/);
  assert.match(text, /FixedUser.*userIds/);
  assert.match(text, /InitiatorManager.*level/);
});

test('只读接入状态与真实通知分开，聚合表单查询使用已支持的命令', () => {
  const text = read(guide);
  assert.match(text, /feishuEnabled.*feishuConnectStatus/);
  assert.match(text, /NOT_CONNECTED.*未接入/);
  assert.match(text, /CONNECTED.*送达/);
  assert.match(text, /草稿.*不触发通知/);
  assert.match(text, /--unbound.*不能.*--keyword.*--page.*--size/);
  assert.match(text, /schema.*不支持.*--output/);
});

test('查询为空、只读、校验失败及写入不确定时保留恢复路径', () => {
  const text = read(guide);
  assert.match(text, /空列表.*--keyword.*bpm get/);
  assert.match(text, /workflow\.bpm\.read.*workflow\.bpm\.write/);
  assert.match(text, /待核对.*--from draft.*已发布/);
  assert.match(text, /非零.*stderr.*stdout/);
  assert.match(text, /diagnostics.*path.*message/);
  assert.match(text, /recovered.*verified.*不再/);
  assert.match(text, /结果未知.*--from draft.*禁止/);
});
