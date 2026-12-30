/* The cases run.js runs, each on desktop and mobile. `plan` says what happens to each request, in order
 * (see run.js); old: 1 = the page carries an expired token; long = seconds, for scheduling only.
 * Names starting with "PR1" / "PR4" rebuild the case lists of those pull requests (2.52.0 / 2.52.1), whose
 * original test files are lost. All of them pass on 2.52.1; the "retry" and "lang" cases are new in 2.52.2. */
'use strict';
const EN = 'Something went wrong. Please try again.', HE = 'משהו השתבש. נא לנסות שוב.';
const cases = [];
const add = (name, more, run) => cases.push(Object.assign({ name, run }, more));
const submit = async (t, q) => { await t.open(q); await t.fill(); await t.press('.tf-submit'); };

/* ------------------------------------------------------------ Retry after a rejected token */
const recovers = (name, plan, q, long) => add('retry: ' + name, { plan, long }, async t => {
	await submit(t, q);
	await t.done(40000);
	t.is('tf_submit requests', t.sent('tf_submit'), 2);
	await t.success();
});
recovers('expired page token, token request fails', { tf_nonce: ['500'] }, { old: 1 });
recovers('expired page token, token request dropped', { tf_nonce: ['drop'] }, { old: 1 });
recovers('expired page token, token request hangs 15 s', { tf_nonce: ['hang'] }, { old: 1 }, 17);
recovers('token endpoint cached with an expired token', { tf_nonce: 'cached' }, {});
recovers('slow resend', { tf_nonce: ['500'], tf_submit: ['pass', 'slow:3000'] }, { old: 1 });


const failsAfter = (name, plan, code, sends, more) => add('retry: ' + name, Object.assign({ plan }, more), async t => {
	const at = Date.now();
	await submit(t, { old: 1 });
	await t.failed(1, 40000);
	const took = Date.now() - at;
	t.ok('total wait ' + took + ' ms', took < (more && more.max || 6000));
	await t.failure(code, sends, more && more.stored);
	t.is('message', t.alerts[0], EN);
});
failsAfter('also gets 403', { tf_nonce: ['500', 'old:3'] }, '403', 2);
failsAfter('new token hangs', { tf_nonce: ['500', 'hang'] }, '403', 1, { long: 17, max: 17000 });
failsAfter('both token requests hang (longest wait)', { tf_nonce: ['hang', 'hang'] }, '403', 1, { long: 32, max: 32000 });
failsAfter('new token answer stalls half way', { tf_nonce: ['500', 'half'] }, '403', 1, { long: 17, max: 17000 });
failsAfter('new token request gets 500', { tf_nonce: ['500', '500'] }, '403', 1);
failsAfter('new token request dropped', { tf_nonce: ['drop', 'drop'] }, '403', 1);
failsAfter('same rejected token again', { tf_nonce: 'old:2' }, '403', 1);
failsAfter('resend gets 502', { tf_nonce: ['500'], tf_submit: ['pass', '502'] }, '502', 2);
failsAfter('resend gets a firewall 403', { tf_nonce: ['500'], tf_submit: ['pass', '403html'] }, '403', 2);
failsAfter('resend dropped', { tf_nonce: ['500'], tf_submit: ['pass', 'drop'] }, 'network', 2);
failsAfter('resend stored but answer lost', { tf_nonce: ['500'], tf_submit: ['pass', 'lost'] }, 'network', 2, { stored: 1 });

add('retry: press again after a final failure', { plan: { tf_nonce: ['500', 'old:3'] } }, async t => {
	await submit(t, { old: 1 });
	await t.failed(1);
	await t.failure('403', 2);
	await t.press('.tf-submit');
	await t.done();
	await t.success(1);
});
add('retry: a second press gets its own retry', { plan: { tf_nonce: ['500', '500', '500', 'pass'] } }, async t => {
	await submit(t, { old: 1 });
	await t.failed(1);
	await t.press('.tf-submit');
	await t.done();
	t.is('tf_submit requests', t.sent('tf_submit'), 3);
	await t.success(1);
});
add('retry: double-click, then presses during the retry', { plan: { tf_nonce: ['500', 'slow:2000'] } }, async t => {
	await t.open({ old: 1 }); await t.fill();
	await t.page.evaluate(() => { const b = document.querySelector('.tf-submit'); b.click(); b.click(); });
	await t.until('retry started', () => t.sent('tf_nonce') === 2);
	t.is('button blocked', await t.page.isDisabled('.tf-submit'), true);
	await t.page.evaluate(() => document.querySelector('.tf-submit').click());
	await t.page.press('[data-key=name]', 'Enter');
	await t.done();
	t.is('tf_submit requests', t.sent('tf_submit'), 2);
	await t.success();
});

/* ---------------------------------------------------------- Failures that are never resent */
for (const [label, kind, code, stored] of [
	['no resend: firewall 403 with HTML', '403html', '403'], ['no resend: 403 with JSON', '403json', '403'], ['no resend: empty 403', '403empty', '403'], ['no resend: 403 with 0', '403zero', '403'],
	['no resend: 400 with -1', '400minus1', '400'], ['no resend: 200 with -1', '200minus1', '200'], ['no resend: 500', '500', '500'], ['no resend: 504', '504', '504'],
	['no resend: stored but answer lost', 'lost', 'network', 1],
	['PR1 502', '502', '502'], ['PR1 200 success:false', '200fail', '200'], ['PR1 200 non-JSON', '200html', '200'], ['PR1 network failure', 'drop', 'network'],
	// The token is still valid here, so the server hands out the same one again and there is nothing to resend with.
	['PR1 403 with -1', '403minus1', '403']]) {
	add(label, { plan: { tf_submit: [kind] } }, async t => {
		await submit(t);
		await t.failed(1);
		await t.failure(code, 1, stored);
		if (kind !== '403minus1') { t.is('token requests', t.sent('tf_nonce'), 1); }
	});
}

/* ------------------------------------------------- The rest of the two PRs' case lists */
const plain = (name, plan, q, long, more) => add('PR4 ' + name, Object.assign({ plan, long }, more), async t => {
	await submit(t, q);
	await t.done(20000);
	t.is('tf_submit requests', t.sent('tf_submit'), 1);
	await t.success();
});
plain('normal submit', {}, {});
plain('expired page token, new token arrives', {}, { old: 1 });
plain('token request fails, page token valid', { tf_nonce: ['500'] }, {});
plain('token request dropped, page token valid', { tf_nonce: ['drop'] }, {});
plain('token never answers, page token valid', { tf_nonce: ['hang'] }, {}, 16);
plain('token stalls half way, page token valid', { tf_nonce: ['half'] }, {}, 16);
plain('token answers after the limit', { tf_nonce: ['slow:17000'] }, {}, 16);
plain('token slow but under the limit', { tf_nonce: ['slow:5000'] }, { old: 1 }, 6);
plain('slow tf_submit', { tf_submit: ['slow:5000'] }, {}, 6);
add('PR4 double click + Enter', {}, async t => {
	await t.open(); await t.fill();
	await t.page.evaluate(() => { const b = document.querySelector('.tf-submit'); b.click(); b.click(); });
	await t.page.press('[data-key=name]', 'Enter');
	await t.done();
	t.is('tf_submit requests', t.sent('tf_submit'), 1);
	await t.success();
});
add('PR1 two failures in a row, then success', { plan: { tf_submit: ['502', 'drop'] } }, async t => {
	await submit(t);
	await t.failed(1); await t.press('.tf-submit');
	await t.failed(2); await t.press('.tf-submit');
	await t.done();
	const ev = await t.events('form_error');
	t.is('codes', ev.map(e => e.error_code), ['502', 'network']);
	t.ok('event_id is unique', ev[0].event_id !== ev[1].event_id && /^tfe_/.test(ev[0].event_id));
	await t.success(2);
});
add('PR1 form_error fields', { plan: { tf_submit: ['502'] } }, async t => {
	await submit(t); await t.failed(1);
	const ev = (await t.events('form_error'))[0];
	t.is('keys', Object.keys(ev).filter(k => !/^gtm/.test(k)), ['event', 'event_id', 'form_id', 'form_name', 'form_type', 'form_intent', 'error_code', 'event_origin']);
	t.is('intent', ev.form_intent, 'generate_lead');
});
add('PR1 form without an intent', { plan: { tf_submit: ['502'] } }, async t => {
	await submit(t, { fx: 'nointent' }); await t.failed(1);
	t.is('has intent', 'form_intent' in (await t.events('form_error'))[0], false);
});
add('PR1 validation error', {}, async t => {
	await t.open(); await t.press('.tf-submit'); await t.sleep(300);
	t.is('requests', [t.sent('tf_submit'), t.sent('tf_nonce'), t.alerts.length, (await t.events('form_error')).length], [0, 0, 0, 0]);
	t.is('text', await t.page.textContent('.tf-field-text .tf-error'), 'This field is required.');
});
add('PR1 dataLayer that throws', { plan: { tf_submit: ['502'] } }, async t => {
	await t.open(); await t.fill();
	await t.page.evaluate(() => { const p = window.dataLayer.push; window.dataLayer.push = function (e) { if (e.event === 'form_error') { throw new Error('x'); } return p.apply(this, arguments); }; });
	await t.press('.tf-submit'); await t.failed(1);
	t.is('button usable', await t.page.isEnabled('.tf-submit'), true);
});
add('PR1 success followed by an exception', {}, async t => {
	await t.open(); await t.fill();
	await t.page.evaluate(() => { const p = window.dataLayer.push; window.dataLayer.push = function (e) { if (e.event === 'form_submission') { throw new Error('x'); } return p.apply(this, arguments); }; });
	await t.press('.tf-submit'); await t.failed(1);
	t.is('form_error', (await t.events('form_error')).length, 0);
	t.is('tf_submit requests', t.sent('tf_submit'), 1);
	t.is('rows', (await t.rows()).length, 1);
});
add('PR4 TF_FORM missing', {}, async t => {
	await t.open(); await t.fill();
	await t.page.evaluate(() => { window.TF_FORM = undefined; });
	await t.press('.tf-submit'); await t.failed(1);
	await t.failure('network', 0);
});

/* ---------------------------------------------------------------------------- reCAPTCHA */
const rc = body => 'window.fxCalls = 0; window.grecaptcha = { ready: function (f) { f(); }, execute: function () { var n = ++window.fxCalls; ' + body + ' } };';
const RC_OK = rc('return Promise.resolve("good" + n);');
plain('reCAPTCHA token accepted', {}, {}, 0, { recaptcha: RC_OK });
const flagged = (name, script, long, throws) => add('PR4 reCAPTCHA ' + name, { recaptcha: script, long, throws }, async t => {
	await submit(t); await t.done(20000); await t.sleep(300);
	t.is('rows', (await t.rows()).map(r => r.flag), ['spam']);
	t.is('webhooks', t.hooks, []);
	t.is('form_submission', (await t.events('form_submission')).length, 1);
});
flagged('script blocked', ';');
flagged('rejects', rc('return Promise.reject();'));
flagged('never resolves', rc('return new Promise(function () {});'), 16);
flagged('never ready', 'window.grecaptcha = { ready: function () {}, execute: function () {} };', 16);
flagged('throws in a later ready() callback', 'window.grecaptcha = { ready: function (f) { setTimeout(f, 50); }, execute: function () { throw new Error("x"); } };', 16, true);
flagged('low score', rc('return Promise.resolve("bad");'));
add('retry: reCAPTCHA token is renewed', { plan: { tf_nonce: ['500'] }, recaptcha: RC_OK }, async t => {
	await submit(t, { old: 1 }); await t.done();
	t.is('tokens sent', t.log.filter(x => x.action === 'tf_submit').map(x => x.params.getAll('recaptcha_token')), [['good1'], ['good2']]);
	await t.success();
});
add('retry: reCAPTCHA fails the second time, first token is used', { plan: { tf_nonce: ['500'] }, recaptcha: rc('return n === 1 ? Promise.resolve("good1") : Promise.reject();') }, async t => {
	await submit(t, { old: 1 }); await t.done();
	t.is('tokens sent', t.log.filter(x => x.action === 'tf_submit').map(x => x.params.getAll('recaptcha_token')), [['good1'], ['good1']]);
	await t.success();
});

/* --------------------------------------------------------------------------- Multi-step */
const step1 = async (t, q) => { await t.open(Object.assign({ fx: 'multi' }, q)); await t.fill(); await t.press('.tf-step.is-active .tf-next'); await t.page.fill('[data-key=company]', 'Acme'); };
const stepEvents = async t => (await t.events('form_step')).map(e => [e.form_step, e.final_step]);
add('PR1 multi-step, form_submission on the last step', {}, async t => {
	await step1(t);
	await t.until('partial row', async () => (await t.rows()).length === 1);
	t.is('partial', (await t.rows())[0].status, 'partial');
	await t.press('.tf-submit'); await t.done();
	t.is('form_step', await stepEvents(t), [[1, false], [2, true]]);
	await t.success();
});
for (const fx of ['multi', 'early']) {
	add('multi: retry recovers (' + fx + ')', { plan: { tf_nonce: ['pass', '500'] } }, async t => {
		await step1(t, { fx, old: 1 });
		await t.until('partial row', async () => (await t.rows()).length === 1);
		await t.press('.tf-submit'); await t.done();
		t.is('tf_submit requests', t.sent('tf_submit'), 2);
		t.is('form_step', await stepEvents(t), [[1, false], [2, true]]);
		await t.success();
	});
}
add('PR1 multi-step, form_submission on step 1, final submit fails', { plan: { tf_submit: ['502'] } }, async t => {
	await step1(t, { fx: 'early' }); await t.press('.tf-submit'); await t.failed(1);
	t.is('events', [(await t.events('form_submission')).length, (await t.events('form_error')).length], [1, 1]);
});
add('multi: retry fails, Back, Next, submit again', { plan: { tf_nonce: ['pass', '500', '500'] } }, async t => {
	await step1(t, { old: 1 }); await t.press('.tf-submit'); await t.failed(1);
	t.is('typed value', await t.page.inputValue('[data-key=company]'), 'Acme');
	await t.press('.tf-step.is-active .tf-back'); await t.press('.tf-step.is-active .tf-next'); await t.press('.tf-submit');
	await t.done(); await t.success(1);
});
add('PR4 multi-step, hung token: visitor moves on, late ping dropped after the submit', { plan: { tf_nonce: ['hang'] }, long: 17 }, async t => {
	const at = Date.now();
	await step1(t); await t.press('.tf-submit'); await t.done();
	t.ok('visitor had to wait', Date.now() - at < 6000);
	await t.sleep(15500);
	t.is('tf_step requests', t.sent('tf_step'), 0);
	await t.success();
});
add('PR1 multi-step, form_submission on step 1', {}, async t => {
	await step1(t, { fx: 'early' });
	t.is('fired on step 1', (await t.events('form_submission')).length, 1);
	await t.press('.tf-submit'); await t.done(); await t.success();
});
add('PR1 multi-step, form_submission on the last step, final submit fails', { plan: { tf_submit: ['502'] } }, async t => {
	await step1(t); await t.press('.tf-submit'); await t.failed(1);
	t.is('events', [(await t.events('form_submission')).length, (await t.events('form_error')).length], [0, 1]);
});
add('PR4 multi-step, hung token: older ping dropped behind a newer one', { plan: { tf_nonce: ['hang'] }, long: 17 }, async t => {
	await step1(t);
	await t.press('.tf-step.is-active .tf-back'); await t.press('.tf-step.is-active .tf-next');
	await t.sleep(15500);
	t.is('tf_step requests', t.sent('tf_step'), 1);
	t.is('rows', (await t.rows()).map(r => r.status), ['partial']);
});
add('PR4 multi-step, hung token: failed submit, Back, Next, retry', { plan: { tf_nonce: ['pass', 'pass', 'hang'], tf_submit: ['502'] }, long: 17 }, async t => {
	await step1(t); await t.press('.tf-submit'); await t.failed(1);
	await t.press('.tf-step.is-active .tf-back'); await t.press('.tf-step.is-active .tf-next'); await t.press('.tf-submit');
	await t.done(); await t.sleep(15500);
	t.is('tf_step requests', t.sent('tf_step'), 1);
	await t.success(1);
});
// The visitor goes Back and Next while the submit is still waiting; that step ping gets its token late.
const lateping = (name, plan) => add('multi: ' + name, { plan, long: 9 }, async t => {
	await step1(t, { old: 1 });
	await t.until('first ping', () => t.sent('tf_step') === 1);
	await t.press('.tf-submit');
	await t.until('first submit', () => t.sent('tf_submit') === 1);
	await t.until('token for the retry', () => t.sent('tf_nonce') === 3);
	await t.press('.tf-step.is-active .tf-back'); await t.press('.tf-step.is-active .tf-next');
	await t.until('accepted', async () => (await t.events('form_submission')).length === 1, 12000);
	await t.sleep(4000);
	t.is('tf_step requests', t.sent('tf_step'), 1);
	await t.success();
});
lateping('ping released while the resend is on its way', { tf_nonce: ['pass', '500', 'slow:1500', 'slow:3500'], tf_submit: ['pass', 'slow:4000'] });
lateping('ping released after the resend was accepted', { tf_nonce: ['pass', '500', 'slow:1500', 'slow:5000'] });

/* ----------------------------------------------------------------------------- Language */
const lang = (name, q, want) => add('lang: ' + name, { plan: { tf_submit: ['502'] } }, async t => {
	await submit(t, q); await t.failed(1);
	t.is('message', t.alerts[0], want);
	t.ok('non-ASCII hyphen', !/[\u2010-\u2015\u05BE]/.test(t.alerts[0]));
});
lang('html lang he-IL', { lang: 'he-IL', dir: 'rtl' }, HE);
lang('html lang he', { lang: 'he' }, HE);
lang('html lang iw', { lang: 'iw' }, HE);
lang('no lang, Hebrew site', { lang: '', locale: 'he_IL' }, HE);
lang('no lang, English site', { lang: '' }, EN);
lang('English page on a Hebrew site', { lang: 'en-US', locale: 'he_IL' }, EN);
lang('Hebrew form, rtl, lang en-US', { fx: 'hebrew', lang: 'en-US', dir: 'rtl' }, HE);
lang('English form, rtl, lang ar', { lang: 'ar', dir: 'rtl' }, EN);
lang('English page', { lang: 'en-US' }, EN);
lang('site text wins on a Hebrew page', { lang: 'he-IL', own: 1 }, 'OWN ERROR');
lang('site text wins on an English page', { own: 1 }, 'OWN ERROR');
for (const [name, plan, long] of [['403 after the retry', { tf_nonce: ['500', 'old:3'] }], ['firewall 403', { tf_submit: ['403html'] }], ['dropped', { tf_submit: ['drop'] }], ['not JSON', { tf_submit: ['200html'] }]]) {
	add('lang: Hebrew message, ' + name, { plan, long }, async t => { await submit(t, { lang: 'he-IL', old: 1 }); await t.failed(1); t.is('messages', t.alerts, [HE]); });
}
add('lang: Hebrew message, TF_FORM missing', {}, async t => {
	await t.open({ lang: 'he-IL' }); await t.fill(); await t.page.evaluate(() => { window.TF_FORM = undefined; });
	await t.press('.tf-submit'); await t.failed(1); t.is('messages', t.alerts, [HE]);
});
const RULES = {
	name: ['', 'This field is required.', 'שדה חובה.'], email: ['x', 'Enter a valid email address.', 'יש להזין כתובת אימייל תקינה.'],
	work: ['a@gmail.com', 'Please enter your work email address.', 'יש להזין כתובת אימייל עסקית.'],
	short: ['a', 'Must be at least 3 characters.', 'יש להזין לפחות 3 תווים.'], long: ['abcdefgh', 'Must be at most 5 characters.', 'אפשר להזין עד 5 תווים.'],
	low: ['1', 'Must be 10 or more.', 'הערך המינימלי הוא 10.'], high: ['99', 'Must be 20 or less.', 'הערך המקסימלי הוא 20.'],
	after: ['2001-01-01', 'Please choose a later date.', 'יש לבחור תאריך מאוחר יותר.'], before: ['2101-01-01', 'Please choose an earlier date.', 'יש לבחור תאריך מוקדם יותר.'],
	pick: [null, 'Please select an option.', 'יש לבחור אפשרות.']
};
for (const [code, col] of [['en-US', 1], ['he-IL', 2]]) {
	add('lang: every field message, ' + code, {}, async t => {
		await t.open({ fx: 'rules', lang: code, dir: col === 2 ? 'rtl' : 'ltr' });
		// Set by script: typing would stop at maxlength.
		await t.page.evaluate(v => Object.keys(v).forEach(k => { const e = document.querySelector('[data-key=' + k + ']'); if (v[k][0] !== null) { e.value = v[k][0]; } }), RULES);
		await t.press('.tf-submit');
		const got = await t.page.evaluate(ks => ks.map(k => { const e = document.querySelector('[data-key=' + k + ']').closest('.tf-field').querySelector('.tf-error'); return e.hidden ? '' : e.textContent; }), Object.keys(RULES));
		t.is('texts', got, Object.values(RULES).map(r => r[col]));
	});
}
add('lang: site text wins for a field message', {}, async t => {
	await t.open({ fx: 'rules', lang: 'he-IL', own: 1 }); await t.press('.tf-submit');
	t.is('text', await t.page.textContent('.tf-field-text .tf-error'), 'OWN REQUIRED');
});

module.exports = cases;
