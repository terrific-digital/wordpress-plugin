/* Form submit tests: a real browser against a real WordPress, with a proxy in between that breaks
 * chosen requests. Usage: node run.js <plugin dir> [--only=text] [--port=8700] [--jobs=10] */
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const { chromium, devices } = require('playwright');
const tests = require('./cases.js');

const arg = (name, dflt) => { const a = process.argv.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : dflt; };
const plugin = process.argv[2], port = +arg('port', 8700), backend = port + 1, only = arg('only', '');
const base = 'http://127.0.0.1:' + port;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---- Proxy. Each test has an id in a cookie and a plan: { tf_nonce: ['hang', 'pass'], ... }, one
 * entry per request in order; 'pass' after the last one. A plain string applies to every request. */
const plans = {};
const html403 = '<html><body><h1>403 Forbidden</h1></body></html>';
const CANNED = {
	'403html': [403, 'text/html', html403], '403json': [403, 'application/json', '{"success":false,"data":{"message":"blocked"}}'],
	'403empty': [403, 'text/html', ''], '403zero': [403, 'text/html', '0'], '403minus1': [403, 'text/html', '-1'], '200minus1': [200, 'text/html', '-1'], '400minus1': [400, 'text/html', '-1'],
	'500': [500, 'text/html', 'error'], '502': [502, 'text/html', 'error'], '504': [504, 'text/html', 'error'],
	'200html': [200, 'text/html', '<p>hi</p>'], '200fail': [200, 'application/json', '{"success":false}']
};
function forward(req, body, res, extra, delay, lose) {
	const up = http.request({ host: '127.0.0.1', port: backend, path: req.url, method: req.method, headers: Object.assign({}, req.headers, extra) }, r => {
		const chunks = [];
		r.on('data', c => chunks.push(c)).on('end', () => setTimeout(() => {
			if (lose) { res.destroy(); return; }
			const h = Object.assign({}, r.headers); delete h['transfer-encoding'];
			res.writeHead(r.statusCode, h); res.end(Buffer.concat(chunks));
		}, delay || 0));
	});
	up.on('error', () => res.destroy());
	up.end(body);
}
const server = http.createServer((req, res) => {
	const chunks = [];
	req.on('data', c => chunks.push(c)).on('end', () => {
		const body = Buffer.concat(chunks), text = body.toString();
		if (req.url === '/fx-hook') {
			const p = JSON.parse(text), id = ((p.data && p.data.email) || '').split('@')[0];
			if (plans[id]) { plans[id].hooks.push(p.event); }
			res.end('ok'); return;
		}
		const id = (/(?:^|; )fx=([^;]*)/.exec(req.headers.cookie || '') || [])[1], plan = plans[id];
		const params = new URLSearchParams(req.method === 'POST' ? text : req.url.split('?')[1] || '');
		const action = params.get('action');
		if (!plan || !/admin-ajax/.test(req.url) || !/^tf_/.test(action || '')) { forward(req, body, res); return; }
		const list = plan.plan[action] || [], n = plan.log.filter(x => x.action === action).length;
		const kind = typeof list === 'string' ? list : (list[n] || 'pass');
		plan.log.push({ action, kind, at: Date.now(), params });
		const [, name, value] = /^([^:]*):?(.*)$/.exec(kind);
		if (name === 'pass') { forward(req, body, res); }
		else if (name === 'hang') { /* no answer, ever */ }
		else if (name === 'half') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.write('{"succ'); }
		else if (name === 'drop') { res.destroy(); }
		else if (name === 'lost') { forward(req, body, res, {}, 0, true); }       // the server got it, the answer is lost
		else if (name === 'slow') { forward(req, body, res, {}, +value); }        // handled at once, answered late
		else if (name === 'old') { forward(req, body, res, { 'x-fx-old': value }); } // expired token
		else if (name === 'cached') { forward(req, body, res, params.has('retry') ? {} : { 'x-fx-old': '2' }); }
		else { const c = CANNED[name]; if (!c) { throw new Error('unknown kind ' + kind); } res.writeHead(c[0], { 'Content-Type': c[1] }); res.end(c[2]); }
	});
});

async function runOne(browser, test, device, id) {
	const problems = [], plan = plans[id] = { plan: test.plan || {}, log: [], hooks: [] };
	const ctx = await browser.newContext(device === 'mobile' ? devices['iPhone 13'] : { viewport: { width: 1280, height: 900 } });
	await ctx.addCookies([{ name: 'fx', value: id, url: base }].concat(test.recaptcha ? [{ name: 'fx_rc', value: '1', url: base }] : []));
	await ctx.route(/google\.com/, r => r.abort());
	const page = await ctx.newPage();
	page.setDefaultTimeout(8000);
	const alerts = [], errors = [];
	page.on('dialog', d => { alerts.push(d.message()); d.dismiss().catch(() => {}); });
	page.on('pageerror', e => errors.push(e.message));
	if (test.recaptcha) { await page.addInitScript(test.recaptcha); }
	const t = {
		page, alerts, errors, email: id + '@example.org', log: plan.log, hooks: plan.hooks, sleep,
		is(what, got, want) { const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { problems.push(what + ': got ' + g + ', want ' + w); } },
		ok(what, cond) { if (!cond) { problems.push(what); } },
		sent: a => plan.log.filter(x => x.action === a).length,
		press: sel => device === 'mobile' ? page.tap(sel) : page.click(sel),
		async open(q) { await page.goto(base + '/?' + new URLSearchParams(Object.assign({ fx: 'single', lang: 'en-US' }, q))); },
		async fill() { await page.fill('[data-key=name]', 'Test Person'); await page.fill('[data-key=email]', t.email); },
		async until(what, fn, ms) { const end = Date.now() + (ms || 8000); while (Date.now() < end) { if (await fn()) { return true; } await sleep(50); } problems.push('timed out: ' + what); return false; },
		done: ms => t.until('thank-you', () => page.isVisible('.tf-thankyou'), ms),
		failed: (n, ms) => t.until('message ' + n, () => alerts.length >= n, ms),
		events: async name => (await page.evaluate(() => window.dataLayer)).filter(e => e.event === name),
		rows: async () => (await fetch('http://127.0.0.1:' + backend + '/wp-admin/admin-ajax.php?action=fx_rows&email=' + t.email)).json(),
		// Everything that must hold after a lead went through, `errs` failures shown before it.
		async success(errs) {
			await sleep(400);
			for (const e of ['form_submission', 'generate_lead', 'fx_custom']) { t.is(e, (await t.events(e)).length, 1); }
			t.is('form_error events', (await t.events('form_error')).length, errs || 0);
			t.is('messages', alerts.length, errs || 0);
			t.is('rows', (await t.rows()).map(r => [r.status, r.flag]), [['completed', '']]);
			t.is('webhooks', plan.hooks, ['form_submission']);
		},
		// Everything that must hold after the visitor saw a failure.
		async failure(code, sends, stored) {
			await sleep(400);
			const ev = await t.events('form_error');
			t.is('error codes', ev.map(e => e.error_code), [code]);
			t.ok('form_error carries values: ' + JSON.stringify(ev), !/example|Test Person|form_fields/.test(JSON.stringify(ev)));
			t.is('messages', alerts.length, 1);
			for (const e of ['form_submission', 'generate_lead', 'fx_custom']) { t.is(e, (await t.events(e)).length, 0); }
			t.is('tf_submit requests', t.sent('tf_submit'), sends);
			t.is('rows', (await t.rows()).length, stored || 0);
			t.is('button usable', await page.isEnabled('.tf-submit'), true);
			t.is('button not loading', await page.locator('.tf-submit.tf-loading').count(), 0);
			t.is('typed values', [await page.inputValue('[data-key=name]'), await page.inputValue('[data-key=email]')], ['Test Person', t.email]);
			t.is('no thank-you', await page.isVisible('.tf-thankyou'), false);
		}
	};
	try { await test.run(t); if (!test.throws) { t.is('page errors', errors, []); } }
	catch (e) { problems.push('exception: ' + e.message.split('\n')[0]); }
	await ctx.close();
	return problems;
}

(async () => {
	const site = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'td-fixture-')), 'site');
	console.log(execFileSync('bash', [path.join(__dirname, 'setup.sh'), plugin, site, port], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim());
	const php = spawn('php', ['-S', '127.0.0.1:' + backend, '-t', site], { env: Object.assign({}, process.env, { PHP_CLI_SERVER_WORKERS: '8' }), stdio: 'ignore', detached: true });
	const stop = () => { try { process.kill(-php.pid); } catch (e) {} };
	process.on('exit', stop); process.on('SIGINT', () => process.exit(1));
	await new Promise(r => server.listen(port, '127.0.0.1', r));
	for (let i = 0; ; i++) { try { await fetch('http://127.0.0.1:' + backend + '/wp-admin/admin-ajax.php?action=tf_nonce'); break; } catch (e) { if (i > 50) { throw e; } await sleep(100); } }
	const browser = await chromium.launch();
	const queue = [];
	for (const test of tests) { for (const device of ['desktop', 'mobile']) { if (!only || test.name.includes(only)) { queue.push({ test, device }); } } }
	queue.sort((a, b) => (b.test.long || 0) - (a.test.long || 0)); // longest first keeps the run short
	const total = queue.length; let bad = 0, n = 0;
	await Promise.all(Array.from({ length: +arg('jobs', 10) }, async () => {
		for (let job; (job = queue.shift());) {
			const problems = await runOne(browser, job.test, job.device, 'fx' + (++n) + 'x');
			if (problems.length) { bad++; }
			console.log((problems.length ? 'FAIL ' : 'ok   ') + job.test.name + ' [' + job.device + ']' + problems.map(p => '\n       ' + p).join(''));
		}
	}));
	console.log('\n' + (total - bad) + ' of ' + total + ' pass');
	await browser.close(); stop();
	fs.rmSync(path.dirname(site), { recursive: true, force: true });
	process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
