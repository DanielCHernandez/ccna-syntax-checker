// v1.44.1: the Home Labs CLI (terminal + typing line) must end exactly where
// the Tasks box ends, at every text size, for a router, a switch and a PC
// Command Prompt, in a big lab (16.5.1, 25 tasks) and a small one (2.5).
// Usage: node --experimental-websocket cli-height.mjs <chrome-profile-dir> <url>
import { spawn } from 'node:child_process';
const [,, PROFILE, URL] = process.argv;
const chrome = spawn(process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), ['--headless=new', '--remote-debugging-port=9347', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms)); let t;
for (let i = 0; i < 50; i++) { try { t = await (await fetch('http://127.0.0.1:9347/json')).json(); break } catch { await sleep(200) } }
const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id) } if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description) };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) });
const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(x.slice(0, 80) + ' -> ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text)); return r.result.result.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL }); await sleep(1500);
const results = []; const ok = (c, m) => results.push((c ? 'PASS ' : 'FAIL ') + m);
await send('Emulation.setDeviceMetricsOverride', { width: 1300, height: 1000, deviceScaleFactor: 1, mobile: false });
await ev(`document.getElementById('btnPacketTracer').click()`);
const pick = d => ev(`[...document.querySelectorAll('#ptDeviceButtons button')].find(b=>b.textContent==='${d}').click()`);
const gap = () => ev(`(function(){const t=document.querySelector('.pt-task-col').getBoundingClientRect().bottom;
  const a=ptCliArea.style.display!=='none'?ptCliArea:document.getElementById('ptPcCmdArea');return Math.round((t-a.getBoundingClientRect().bottom)*10)/10})()`);
const labs = [['c1_pt_16.5.1_secure_network_devices', ['RTR-A', 'SW-1', 'PC']]];
const small = 'c1_pt_2.5_configure_initial_switch_settings';
labs.push([small, [await ev(`PT_EXERCISES.find(e=>e.id==='${small}').devices.find(d=>d.deviceType!=='pc').id`)]]);
for (const [lab, devs] of labs) {
  await ev(`ptModuleSelect.value='${lab}';ptModuleSelect.dispatchEvent(new Event('change'))`);
  for (const size of ['0.85', '1', '1.15', '1.3', '1.5', '1.7']) {
    await ev(`fontSizeSelect.value='${size}';fontSizeSelect.dispatchEvent(new Event('change'))`); await sleep(100);
    for (const d of devs) {
      await pick(d);
      if (d === 'PC') await ev(`document.getElementById('ptPcTabCmd').click()`);
      const g = await gap();
      ok(Math.abs(g) <= 1, `${lab.slice(0, 18)} size ${size} ${d}: CLI bottom vs Tasks bottom = ${g}px`);
    }
  }
}
// Typing still works after resizing, and new output stays scrolled into view
await ev(`fontSizeSelect.value='1';fontSizeSelect.dispatchEvent(new Event('change'))`);
await ev(`ptModuleSelect.value='c1_pt_16.5.1_secure_network_devices';ptModuleSelect.dispatchEvent(new Event('change'))`);
await pick('RTR-A');
for (let i = 0; i < 6; i++) await ev(`ptInputEl.value='show ip interface brief';handlePtSubmit()`);
ok(await ev(`ptTerminalEl.scrollTop + ptTerminalEl.clientHeight >= ptTerminalEl.scrollHeight - 2`), 'terminal stays scrolled to the newest output');
await ev(`ptTopologyBtn.click()`); await sleep(100);
ok(Math.abs(await gap()) <= 1, 'still lined up with the topology diagram open: ' + await gap());
await ev(`ptTopologyPanel.scrollIntoView()`);
{ const sh = await send('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(PROFILE + '-cli-height.png', Buffer.from(sh.result.data, 'base64')); }
ok(errs.length === 0, 'no page errors: ' + JSON.stringify(errs));
console.log(results.join('\n'));
console.log(results.length + ' checks, ' + results.filter(r => r.startsWith('FAIL')).length + ' failed');
ws.close(); chrome.kill(); process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
