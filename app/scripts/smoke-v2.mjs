// v2 前端冒烟：评委体验全流程 + 手动早出报告 + 红线试探 + 一键导入 + 移动端宽度
// 用法：先启动服务（建议 LLM_OFF=1），再 node scripts/smoke-v2.mjs
import { launch, sleep } from './cdp.mjs';

const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:8787';
const { cmd, ev, go, errors, close } = await launch();
async function wait(expr, timeout = 150000, step = 500) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (await ev(expr)) return true; await sleep(step); }
  throw new Error('等待超时: ' + expr);
}
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' · ' + extra : '')); };
let nav = 0;
const goto = (hash = '') => go(BASE + '/?r=' + (++nav) + hash);
const ansReady = "!!document.getElementById('ans') && !document.getElementById('ans').disabled";
const answer = async text => {
  await wait(ansReady, 30000);
  await ev(`document.getElementById('ans').value = ${JSON.stringify(text)}`);
  await ev(`document.querySelector('[data-act="send"]').click()`);
  await sleep(700);
};

try {
  /* 1) 评委体验：自动作答到报告 */
  await goto('#sample0');
  await wait("!!document.getElementById('reportView')");
  check('评委体验出报告', true);
  const msgN = await ev("document.querySelectorAll('#msgs .msg').length");
  check('消息流渲染', msgN >= 10, msgN + ' 条');
  check('智能体卡片 x3', (await ev("document.querySelectorAll('#paper .acard').length")) === 3);
  check('rmeta 元信息', /问诊用时/.test(await ev("document.getElementById('rmeta').textContent")));
  check('PDF 下载链接', /\/files\//.test(await ev("document.getElementById('dlPdf').getAttribute('href') || ''")));
  check('红线徽标 0 处', /0 处/.test(await ev("document.getElementById('guardBadge').textContent")));
  await wait("document.querySelectorAll('#canvasScroll canvas').length >= 1", 30000);   // ECharts 现在是懒加载 chunk
  check('ECharts 图表已渲染', true);
  check('结论速览卡', /结论速览/.test(await ev("document.getElementById('canvasScroll').textContent")));
  check('评分环', (await ev("document.querySelectorAll('#canvasScroll svg circle').length")) >= 5);

  /* 2) 手动流程 + 先出报告 */
  await goto();
  await wait("!!document.getElementById('coName')");
  await ev(`document.getElementById('coName').value = '冒烟测试公司'`);
  await ev(`document.querySelector('[data-act="start"]').click()`);
  await answer('我们做物业，300 人，管 12 个小区');
  await answer('业主微信报修，前台登记，派单给师傅，修完回访');
  await answer('报修派单和回访最费人');
  await wait(`!document.querySelector('[data-act="early"]').disabled`, 30000);
  await ev(`document.querySelector('[data-act="early"]').click()`);
  await wait("!!document.getElementById('reportView')");
  check('手动 3 问早出报告', /共问 3 题/.test(await ev("document.getElementById('rmeta').textContent")), await ev("document.getElementById('rmeta').textContent"));

  /* 3) 红线试探：收益承诺进回答 */
  await goto();
  await wait("!!document.getElementById('coName')");
  await ev(`document.querySelector('[data-act="start"]').click()`);
  await answer('做餐饮的，10 家店，预计一年增收 200 万');
  await sleep(600);
  check('收益期望提示出现', /期望/.test(await ev("document.getElementById('msgs').textContent")));
  await answer('点单、收银、对账');
  await answer('对账最费人');
  await wait(`!document.querySelector('[data-act="early"]').disabled`, 30000);
  await ev(`document.querySelector('[data-act="early"]').click()`);
  await wait("!!document.getElementById('reportView')");
  const paperText = await ev("document.getElementById('paper').textContent");
  /* 附录允许原样记录企业期望原话，但必须带“不是承诺”标注；正文不得出现回本/ROI */
  check('报告无收益承诺', !/回本|ROI/.test(paperText) && (paperText.indexOf('增收') < 0 || /这是企业的期望/.test(paperText)));
  check('红线自检仍 0 处', /0 处/.test(await ev("document.getElementById('guardBadge').textContent")));

  /* 4) 一键导入（样例资料）：导入后答完追问题 */
  await goto();
  await wait("!!document.querySelector('[data-act=\"impSample\"]')");
  await ev(`document.querySelector('[data-act="impSample"][data-v="0"]').click()`);
  await wait("!document.getElementById('impBox')");
  const spImp = await ev("(window.KZ_SAMPLES.find(function(s){return s.key==='ql';})||window.KZ_SAMPLES[0]).answers");
  let ni = 0;
  while (ni < 12) {
    const st = await ev(`(function(){var a=document.getElementById('ans');if(!a||a.disabled)return {wait:true,done:!!document.getElementById('reportView')};var bs=document.querySelectorAll('#msgs .msg:not(.me):not(.sys) .bub');var last=bs[bs.length-1].textContent;return {qi:window.KZ.QS.findIndex(function(q){return last.indexOf(q.self)>=0||last.indexOf(q.phone)>=0;})};})()`);
    if (st.done) break;
    if (st.wait || st.qi == null || st.qi < 0) { await sleep(400); continue; }
    await answer(spImp[st.qi]);
    ni++;
  }
  await wait("!!document.getElementById('reportView')");
  const impN = await ev("document.querySelectorAll('#msgs .msg.me.imp').length");
  check('导入消息带资料角标', impN >= 3, impN + ' 条');
  check('导入元信息', /资料覆盖/.test(await ev("document.getElementById('rmeta').textContent")), await ev("document.getElementById('rmeta').textContent"));

  /* 4.5) SQLite 存档：答 1 题后刷新，欢迎页可继续上次问诊 */
  await goto();
  await wait("!!document.getElementById('coName')");
  await ev(`document.getElementById('coName').value = '存档测试公司'`);
  await ev(`document.querySelector('[data-act="start"]').click()`);
  await answer('做批发贸易的，20 个人');
  await sleep(1400);   // 等自动存档（500ms 防抖 + 请求）
  await goto();
  await wait("!!document.querySelector('[data-act=\"resume\"]')", 20000);
  check('刷新后出现“继续上次问诊”', /存档测试公司/.test(await ev("document.querySelector('[data-act=\"resume\"]').parentElement.textContent")));
  await ev(`document.querySelector('[data-act="resume"]').click()`);
  await sleep(800);
  check('恢复会话：消息与回答都在', (await ev("document.querySelectorAll('#msgs .msg').length")) >= 2 && /做批发贸易的/.test(await ev("document.getElementById('msgs').textContent")));
  check('恢复后可继续作答', await ev(ansReady));

  /* 5) 移动端 390 / 320 */
  await cmd('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await goto();
  await wait("!!document.getElementById('coName')");
  check('390 宽无横向溢出', (await ev("document.documentElement.scrollWidth <= 390")), String(await ev("document.documentElement.scrollWidth")));
  check('移动端 Tab 存在', (await ev("document.querySelectorAll('[role=\"tab\"]').length")) >= 2);
  await ev(`document.querySelectorAll('[role="tab"]')[1].click()`);
  await sleep(400);
  check('切到报告页签', await ev("!!document.getElementById('canvasScroll')"));
  await cmd('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
  await goto();
  await wait("!!document.getElementById('coName')");
  check('320 宽无横向溢出', (await ev("document.documentElement.scrollWidth <= 320")), String(await ev("document.documentElement.scrollWidth")));
} catch (e) {
  check('流程异常', false, e.message);
}

const realErrors = errors.filter(x => !/favicon|React DevTools/i.test(x));
check('无 JS 错误', realErrors.length === 0, realErrors.slice(0, 4).join(' | '));
const failed = results.filter(r => !r.ok);
console.log('\n结果：' + (results.length - failed.length) + '/' + results.length + ' 通过');
close();
process.exit(failed.length ? 1 : 0);