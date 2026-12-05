// Run the official compatibility patch without changing OpenWA's source files.
const fs = require('node:fs');
const path = require('node:path');
const upstream = path.resolve(__dirname, '../OpenWA');
const { applyBackport, DEFAULT_WWJS } = require(path.join(upstream, 'scripts/patch-wwebjs-201832.js'));

if (process.platform === 'win32') {
  for (const root of [
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  ]) {
    if (!root) continue;
    const bin = path.join(root, 'Git', 'usr', 'bin');
    if (fs.existsSync(path.join(bin, 'patch.exe'))) {
      process.env.PATH = bin + path.delimiter + (process.env.PATH || '');
      break;
    }
  }
}

try {
  const result = applyBackport();
  console.log('OpenWA WhatsApp compatibility: ' + (result.reason || result.note));
} catch (error) {
  // Upstream's allowed reject uses POSIX separators; Windows reports backslashes.
  const expected = 'unexpected patch artifact(s) — version skew vs the backport base: src\\structures\\Contact.js.rej.';
  if (process.platform !== 'win32' || !error.message.startsWith(expected)) throw error;
  // The official second pass asserts every required site, including the browser helper.
  applyBackport();
  console.log('OpenWA WhatsApp compatibility: official patch verified on Windows.');
}

const reject = path.join(DEFAULT_WWJS, 'src/structures/Contact.js.rej');
if (fs.existsSync(reject)) {
  const changes = fs
    .readFileSync(reject, 'utf8')
    .split(/\r?\n/)
    .filter((line) => /^[+-]/.test(line) && !/^[+-]{3}/.test(line))
    .map((line) => line.trim());
  if (
    changes.length !== 2 ||
    changes[0] !== '-                    .Contact.find(lid._serialized);' ||
    changes[1] !== '+                    .Contact.find(lid._serialized || lid.$1);'
  ) {
    throw new Error('Unexpected Contact.js patch rejection; retain it for inspection.');
  }
  fs.unlinkSync(reject);
}

// Ensure whatsapp-web.js has the null-safe WAWebSocketModel guard so Client.inject never crashes
const authStorePath = path.join(DEFAULT_WWJS, 'src/util/Injected/AuthStore/AuthStore.js');
if (fs.existsSync(authStorePath)) {
  let content = fs.readFileSync(authStorePath, 'utf8');
  if (content.includes("window.AuthStore.AppState = window.require('WAWebSocketModel').Socket;")) {
    content = content.replace(
      "window.AuthStore.AppState = window.require('WAWebSocketModel').Socket;",
      "const wsModel = window.require ? window.require('WAWebSocketModel') : null;\n    const connModel = window.require ? window.require('WAWebConnModel') : null;\n    window.AuthStore.AppState = wsModel?.Socket || connModel?.Conn || {};"
    );
    fs.writeFileSync(authStorePath, content, 'utf8');
    console.log('Applied null-safe WAWebSocketModel patch to AuthStore.js');
  }
}

const clientJsPath = path.join(DEFAULT_WWJS, 'src/Client.js');
if (fs.existsSync(clientJsPath)) {
  let content = fs.readFileSync(clientJsPath, 'utf8');
  let changed = false;

  if (content.includes("let state = window.require('WAWebSocketModel').Socket.state;")) {
    content = content.replace(
      "let state = window.require('WAWebSocketModel').Socket.state;",
      "const getSocket = () => { try { return window.require?.('WAWebSocketModel')?.Socket; } catch { return null; } };\n            let socket = getSocket();\n            let state = socket?.state;"
    );
    changed = true;
  }

  const oldWaitExpr = "'window.Debug?.VERSION != undefined',";
  const newWaitExpr =
    "'window.Debug?.VERSION != undefined && (Boolean(window.require?.(\"WAWebSocketModel\")?.Socket) || window.location.pathname.startsWith(\"/login\"))',";
  if (content.includes(oldWaitExpr)) {
    content = content.replace(oldWaitExpr, newWaitExpr);
    changed = true;
  }

  // Ensure Service Workers remain enabled (upstream whatsapp-web.js behavior) so WhatsApp Web
  // keeps its native controller/cache intact across restarts instead of forcing SW bypass.
  const bypassBlockPatterns = [
    /\r?\n[ \t]*\/\/ Bypass cached Service Workers so initWebVersionCache\(\) intercepts the main document\r?\n[ \t]*\/\/ on restarts and never falls back to a newer cached WA Web build\.\r?\n[ \t]*await page\.setBypassServiceWorker\(true\);/g,
    /\r?\n[ \t]*await page\.setBypassServiceWorker\(true\);/g,
  ];
  for (const pattern of bypassBlockPatterns) {
    const next = content.replace(pattern, '');
    if (next !== content) {
      content = next;
      changed = true;
    }
  }

  const frameHandler = "        this.pupPage.on('framenavigated', async (frame) => {";
  const guardedFrameHandler =
    frameHandler + "\n            if (frame !== this.pupPage.mainFrame()) return;";
  if (content.includes(frameHandler) && !content.includes('frame !== this.pupPage.mainFrame()')) {
    content = content.replace(frameHandler, guardedFrameHandler);
    changed = true;
  }

  // On logout navigation, close the browser before deleting LocalAuth userDataDir so Windows
  // does not throw EBUSY on locked Chromium journal files and corrupt the profile directory.
  const logoutTargetRegex =
    /(this\.emit\(Events\.DISCONNECTED,\s*'LOGOUT'\);)(\r?\n)([ \t]*)await this\.authStrategy\.logout\(\);\r?\n[ \t]*await this\.authStrategy\.beforeBrowserInitialized\(\);\r?\n[ \t]*await this\.authStrategy\.afterBrowserInitialized\(\);\r?\n[ \t]*this\.lastLoggedOut = false;/;
  if (!content.includes('// Close browser before LocalAuth.logout()')) {
    const next = content.replace(
      logoutTargetRegex,
      '$1$2' +
        '$3// Close browser before LocalAuth.logout() to avoid Windows EBUSY locks.$2' +
        '$3await this.destroy().catch(() => {});$2' +
        '$3await this.authStrategy.logout().catch(() => {});$2' +
        '$3this.lastLoggedOut = false;$2' +
        '$3return;'
    );
    if (next !== content) {
      content = next;
      changed = true;
    }
  }

  // Capture recent WhatsApp Web console diagnostics and track logout trigger source.
  const logoutDiagRegex =
    /([ \t]*)await exposeFunctionIfAbsent\(\r?\n[ \t]*this\.pupPage,\r?\n[ \t]*'onLogoutEvent',\r?\n[ \t]*async \(\) => \{\r?\n[ \t]*this\.lastLoggedOut = true;\r?\n[ \t]*await this\.pupPage\r?\n[ \t]*\.waitForNavigation\(\{ waitUntil: 'load', timeout: 5000 \}\)\r?\n[ \t]*\.catch\(\(_\) => _\);\r?\n[ \t]*\},\r?\n[ \t]*\);/;
  if (!content.includes('_waDiagListenersAttached') && logoutDiagRegex.test(content)) {
    content = content.replace(logoutDiagRegex, (_, indent) => {
      const i1 = `${indent}    `;
      const i2 = `${indent}        `;
      return [
        `${indent}if (!this._waDiagListenersAttached) {`,
        `${i1}this._waDiagListenersAttached = true;`,
        `${i1}this._waDiagLogs = [];`,
        `${i1}const pushWaDiag = (entry) => {`,
        `${i2}this._waDiagLogs.push(\`\${new Date().toISOString()} \${entry}\`);`,
        `${i2}if (this._waDiagLogs.length > 25) {`,
        `${i2}    this._waDiagLogs.shift();`,
        `${i2}}`,
        `${i1}};`,
        `${i1}this.pupPage.on('console', (msg) => {`,
        `${i2}try {`,
        `${i2}    const type = msg.type();`,
        `${i2}    const text = msg.text();`,
        `${i2}    if (`,
        `${i2}        type === 'error' ||`,
        `${i2}        type === 'warning' ||`,
        `${i2}        /WALogger|logout|HistorySync|Syncd|OfflineResume|InvalidAdv|UnknownCompanion|ClientVersionOutdated|MissingEncSalt/i.test(text)`,
        `${i2}    ) {`,
        `${i2}        pushWaDiag(\`[console.\${type}] \${String(text).slice(0, 260)}\`);`,
        `${i2}    }`,
        `${i2}} catch (_) {}`,
        `${i1}});`,
        `${i1}this.pupPage.on('pageerror', (err) => {`,
        `${i2}pushWaDiag(\`[pageerror] \${String(err?.message || err).slice(0, 260)}\`);`,
        `${i1}});`,
        `${indent}}`,
        ``,
        `${indent}await exposeFunctionIfAbsent(`,
        `${i1}this.pupPage,`,
        `${i1}'onLogoutEvent',`,
        `${i1}async (source = 'unknown') => {`,
        `${i2}this._lastLogoutSource = source;`,
        `${i2}this.lastLoggedOut = true;`,
        `${i2}console.warn(`,
        `${i2}    \`[Client] onLogoutEvent triggered (source=\${source}, url=\${this.pupPage?.url?.() || ''})\`,`,
        `${i2});`,
        `${i2}await this.pupPage`,
        `${i2}    .waitForNavigation({ waitUntil: 'load', timeout: 5000 })`,
        `${i2}    .catch((_) => _);`,
        `${i1}},`,
        `${indent});`,
      ].join('\n');
    });
    changed = true;
  }

  const cmdLogoutRegex =
    /Cmd\.on\('logout', async \(\) => \{\r?\n([ \t]*)await window\.onLogoutEvent\(\);\r?\n([ \t]*)\}\);\r?\n([ \t]*)Cmd\.on\('logout_from_bridge', async \(\) => \{\r?\n([ \t]*)await window\.onLogoutEvent\(\);\r?\n([ \t]*)\}\);/;
  if (!content.includes("window.onLogoutEvent('Cmd.logout')") && cmdLogoutRegex.test(content)) {
    content = content.replace(
      cmdLogoutRegex,
      (_, i1, i2, i3, i4, i5) =>
        `Cmd.on('logout', async () => {\n${i1}await window.onLogoutEvent('Cmd.logout');\n${i2}});\n${i3}Cmd.on('logout_from_bridge', async () => {\n${i4}await window.onLogoutEvent('Cmd.logout_from_bridge');\n${i5}});`,
    );
    changed = true;
  }

  // Log full logout URL/reason and diagnostics on LOGOUT; guard framenavigated against /inactive
  // redirects and concurrent inject() calls that otherwise stack 120s auth timeouts.
  const framenavigatedRegex =
    /(this\.pupPage\.on\('framenavigated', async \(frame\) => \{\r?\n[ \t]*if \(frame !== this\.pupPage\.mainFrame\(\)\) \{\r?\n[ \t]*return;\r?\n[ \t]*\}\r?\n)([ \t]*)if \(frame\.url\(\)\.includes\('post_logout=1'\) \|\| this\.lastLoggedOut\) \{\r?\n([ \t]*)(this\.emit\(Events\.DISCONNECTED, 'LOGOUT'\);[\s\S]*?this\.lastLoggedOut = false;\r?\n[ \t]*return;\r?\n[ \t]*\})\r?\n[ \t]*await this\.inject\(\);/;
  if (!content.includes('[Client LOGOUT]') && framenavigatedRegex.test(content)) {
    content = content.replace(framenavigatedRegex, (_, header, indent, innerIndent, body) => {
      const i2 = `${innerIndent}    `;
      return [
        `${header}${indent}if (frame.url().includes('post_logout=1') || this.lastLoggedOut) {`,
        `${innerIndent}const diagSummary = Array.isArray(this._waDiagLogs) && this._waDiagLogs.length`,
        `${i2}? this._waDiagLogs.slice(-10).join(' | ')`,
        `${i2}: 'none';`,
        `${innerIndent}console.error(`,
        `${i2}\`[Client LOGOUT] url=\${frame.url()} source=\${this._lastLogoutSource || (this.lastLoggedOut ? 'lastLoggedOut' : 'url')} diag=\${diagSummary}\`,`,
        `${innerIndent});`,
        `${innerIndent}this._lastLogoutSource = null;`,
        `${innerIndent}${body}`,
        `${indent}if (frame.url().includes('/inactive')) {`,
        `${innerIndent}console.warn('[Client] Skipping inject on inactive WhatsApp route:', frame.url());`,
        `${innerIndent}return;`,
        `${indent}}`,
        `${indent}if (!this._injectPromise) {`,
        `${innerIndent}this._injectPromise = this.inject()`,
        `${i2}.catch((err) => {`,
        `${i2}    console.warn('[Client] Re-inject after navigation failed:', err?.message || err);`,
        `${i2}})`,
        `${i2}.finally(() => {`,
        `${i2}    this._injectPromise = null;`,
        `${i2}});`,
        `${indent}}`,
        `${indent}await this._injectPromise;`,
      ].join('\n');
    });
    changed = true;
  }

  // Detach initial web-version request interception after initial page.goto settles so Chrome's
  // disk HTTP cache stays active alongside WhatsApp Web's Service Worker.
  const pageGotoRegex =
    /([ \t]*)await page\.goto\(WhatsWebURL, \{\r?\n([ \t]*)waitUntil: 'load',\r?\n[ \t]*timeout: 0,\r?\n[ \t]*referer: 'https:\/\/whatsapp\.com\/',\r?\n[ \t]*\}\);/;
  const initCacheInterceptRegex =
    /([ \t]*)if \(versionContent\) \{\r?\n([ \t]*)await this\.pupPage\.setRequestInterception\(true\);\r?\n[ \t]*this\.pupPage\.on\('request', async \(req\) => \{\r?\n[ \t]*if \(req\.url\(\) === WhatsWebURL\) \{\r?\n[ \t]*req\.respond\(\{\r?\n[ \t]*status: 200,\r?\n[ \t]*contentType: 'text\/html',\r?\n[ \t]*body: versionContent,\r?\n[ \t]*\}\);\r?\n[ \t]*\} else \{\r?\n[ \t]*req\.continue\(\);\r?\n[ \t]*\}\r?\n[ \t]*\}\);\r?\n[ \t]*\}/;
  if (!content.includes('_webVersionRequestHandler') && pageGotoRegex.test(content) && initCacheInterceptRegex.test(content)) {
    content = content.replace(pageGotoRegex, (_, indent, innerIndent) => {
      const i1 = innerIndent;
      const i2 = `${innerIndent}    `;
      return [
        `${indent}this._injectPromise = null;`,
        `${indent}try {`,
        `${i1}await page.goto(WhatsWebURL, {`,
        `${i2}waitUntil: 'load',`,
        `${i2}timeout: 0,`,
        `${i2}referer: 'https://whatsapp.com/',`,
        `${i1}});`,
        `${indent}} finally {`,
        `${i1}if (this._webVersionRequestHandler) {`,
        `${i2}page.off('request', this._webVersionRequestHandler);`,
        `${i2}this._webVersionRequestHandler = null;`,
        `${i2}await page.setRequestInterception(false).catch(() => {});`,
        `${i1}}`,
        `${indent}}`,
      ].join('\n');
    });
    content = content.replace(initCacheInterceptRegex, (_, indent, innerIndent) => {
      const i2 = `${innerIndent}    `;
      const i3 = `${innerIndent}        `;
      return [
        `${indent}if (versionContent) {`,
        `${innerIndent}await this.pupPage.setRequestInterception(true);`,
        `${innerIndent}const webVersionRequestHandler = async (req) => {`,
        `${i2}if (req.url() === WhatsWebURL) {`,
        `${i3}req.respond({`,
        `${i3}    status: 200,`,
        `${i3}    contentType: 'text/html',`,
        `${i3}    body: versionContent,`,
        `${i3}}).catch(() => {});`,
        `${i2}} else {`,
        `${i3}req.continue().catch(() => {});`,
        `${i2}}`,
        `${innerIndent}};`,
        `${innerIndent}this._webVersionRequestHandler = webVersionRequestHandler;`,
        `${innerIndent}this.pupPage.on('request', webVersionRequestHandler);`,
        `${indent}}`,
      ].join('\n');
    });
    changed = true;
  }

  // Expose internal WA Web diagnostics (Bridge RPC, Worker CDP, WALogger, Socket.logout,
  // clearCredentialsAndStoredData, WAWebSocketLogoutJob.socketLogout) before logout navigation.
  const misplacedWADiagBlockRegex =
    /\r?\n[ \t]*await exposeFunctionIfAbsent\(\r?\n[ \t]*this\.pupPage,\r?\n[ \t]*'onWADiagEvent',[\s\S]*?\r?\n[ \t]*\);\r?\n/;
  if (content.includes("await exposeFunctionIfAbsent(\n    this.pupPage,\n    'onWADiagEvent'") || content.includes("console.warn(\n                    `[Client] onLogoutEvent triggered (source=${source}, url=${this.pupPage?.url?.() || ''})`,\n                );\n\nawait exposeFunctionIfAbsent(")) {
    const repair = content.replace(misplacedWADiagBlockRegex, '\n');
    if (repair !== content) {
      content = repair;
      changed = true;
    }
  }

  const exposeOnLogoutEndRegex =
    /([ \t]*await exposeFunctionIfAbsent\(\r?\n[ \t]*this\.pupPage,\r?\n[ \t]*'onLogoutEvent',[\s\S]*?\.catch\(\(_\) => _\);\r?\n[ \t]*\},\r?\n[ \t]*\);)/;
  if (!content.includes("'onWADiagEvent'") && exposeOnLogoutEndRegex.test(content)) {
    content = content.replace(exposeOnLogoutEndRegex, (match) => {
      const m = match.match(/^([ \t]*)/);
      const indent = m ? m[1] : '        ';
      const i1 = `${indent}    `;
      const i2 = `${indent}        `;
      return (
        match +
        '\n' +
        [
          `${indent}await exposeFunctionIfAbsent(`,
          `${i1}this.pupPage,`,
          `${i1}'onWADiagEvent',`,
          `${i1}(tag = 'diag', detail = '') => {`,
          `${i2}try {`,
          `${i2}    if (!Array.isArray(this._waDiagLogs)) this._waDiagLogs = [];`,
          `${i2}    const msg = \`[\${tag}] \${String(detail || '').slice(0, 320)}\`;`,
          `${i2}    this._waDiagLogs.push(\`\${new Date().toISOString()} \${msg}\`);`,
          `${i2}    if (this._waDiagLogs.length > 40) this._waDiagLogs.shift();`,
          `${i2}    console.warn(\`[Client WA Diag] \${msg}\`);`,
          `${i2}} catch (_) {}`,
          `${i1}},`,
          `${indent});`,
        ].join('\n')
      );
    });
    changed = true;
  }

  const oldDiagHooksBlockRegex =
    /([ \t]*)if \(!window\.__(?:openwaDiagHooksInstalled|openwaDiagHooksV2|openwaDiagHooksV3)\) \{[\s\S]*?\r?\n[ \t]*\}(\r?\n[ \t]*Cmd\.on\('logout')/;
  if ((content.includes('__openwaDiagHooksInstalled') || content.includes('__openwaDiagHooksV2') || content.includes('__openwaDiagHooksV3')) && !content.includes('__openwaDiagHooksV4') && oldDiagHooksBlockRegex.test(content)) {
    content = content.replace(oldDiagHooksBlockRegex, (_, indent, tail) => `${indent}${tail.trimStart()}`);
    changed = true;
  }

  const cmdOnLogoutAnchorRegex = /([ \t]*)Cmd\.on\('logout', async \(\) => \{/;
  if (!content.includes('__openwaDiagHooksV4') && cmdOnLogoutAnchorRegex.test(content)) {
    content = content.replace(cmdOnLogoutAnchorRegex, (match, indent) => {
      const i1 = `${indent}    `;
      const i2 = `${indent}        `;
      const i3 = `${indent}            `;
      return (
        [
          `${indent}if (!window.__openwaDiagHooksV4) {`,
          `${i1}window.__openwaDiagHooksV4 = true;`,
          `${i1}window.__openwaDiagHooksV3 = true;`,
          `${i1}window.__openwaDiagHooksInstalled = true;`,
          `${i1}const formatDiagArgs = (args) => args.map((a) => {`,
          `${i2}if (typeof a === 'string') return a;`,
          `${i2}if (Array.isArray(a)) return a.join(',');`,
          `${i2}if (a instanceof Error) return a.message || a.name;`,
          `${i2}try { return JSON.stringify(a); } catch (_) { return String(a); }`,
          `${i1}}).join(' ').slice(0, 300);`,
          `${i1}const wrapFn = (obj, prop, tag, filterRe) => {`,
          `${i2}if (!obj || typeof obj[prop] !== 'function' || obj[prop].__openwaWrapped) return;`,
          `${i2}const orig = obj[prop];`,
          `${i2}const wrapped = function (...args) {`,
          `${i3}try {`,
          `${i3}    const msg = formatDiagArgs(args);`,
          `${i3}    if (!filterRe || filterRe.test(msg)) {`,
          `${i3}        window.onWADiagEvent?.(tag, msg);`,
          `${i3}    }`,
          `${i3}} catch (_) {}`,
          `${i3}return orig.apply(this, args);`,
          `${i2}};`,
          `${i2}wrapped.__openwaWrapped = true;`,
          `${i2}try { obj[prop] = wrapped; } catch (_) {}`,
          `${i1}};`,
          `${i1}const hookMod = (modName, attachFn) => {`,
          `${i2}try { attachFn(window.require(modName)); } catch (_) {}`,
          `${i2}try { window.requireLazy?.([modName], (m) => { try { attachFn(m); } catch (_) {} }); } catch (_) {}`,
          `${i1}};`,
          `${i1}const diagRe = /logout|salt|offline-resume|restoreChatsAndMessages|restoreDataFromStorage|statusId null|StatusCollection|called find without|Updater:|\\[reload\\]|\\[canonical\\]|\\[Auto-refresh\\]|\\[mixed-revisions\\]|take ?over|dexie database|ws2:user logged out|ws2:state change|ws2:stream change|enc_salt|client_fatal|web_fail|unregistered|unexpected|OpenWA Guard/i;`,
          `${i1}hookMod('WALogger', (m) => {`,
          `${i2}wrapFn(m, 'ERROR', 'WALogger.ERROR');`,
          `${i2}wrapFn(m, 'WARN', 'WALogger.WARN');`,
          `${i2}wrapFn(m, 'LOG', 'WALogger.LOG', diagRe);`,
          `${i1}});`,
          `${i1}hookMod('WAWebSocketLogoutJob', (m) => wrapFn(m, 'socketLogout', 'WAWebSocketLogoutJob.socketLogout'));`,
          `${i1}hookMod('WAWebSocketBridgeApi', (m) => {`,
          `${i2}for (const cand of [m, ...(m && typeof m === 'object' ? Object.values(m) : [])]) {`,
          `${i3}if (cand && (typeof cand === 'object' || typeof cand === 'function')) {`,
          `${i3}    for (const fn of ['triggerLogoutDiagnosticFromBridge', 'socketLogout', 'triggerLogoutFromBridge', 'triggerStartingLogoutFromBridge', 'triggerUnexpectedLogoutModalFromBridge']) {`,
          `${i3}        wrapFn(cand, fn, \`Bridge.\${fn}\`);`,
          `${i3}    }`,
          `${i3}}`,
          `${i2}}`,
          `${i1}});`,
          `${i1}hookMod('WAWebCmd', (m) => {`,
          `${i2}const cmd = m?.Cmd;`,
          `${i2}wrapFn(cmd, 'onLogoutFromBridge', 'Cmd.onLogoutFromBridge');`,
          `${i2}wrapFn(cmd, 'onUnexpectedLogoutModalFromBridge', 'Cmd.onUnexpectedLogoutModalFromBridge');`,
          `${i1}});`,
          `${i1}hookMod('WAWebBackendEventBus', (m) => {`,
          `${i2}const bus = m?.BackendEventBus;`,
          `${i2}wrapFn(bus, 'triggerLogout', 'BackendEventBus.triggerLogout');`,
          `${i2}wrapFn(bus, 'triggerStorageInitializationError', 'BackendEventBus.triggerStorageInitializationError');`,
          `${i1}});`,
          `${i1}hookMod('WAWebSocketModel', (m) => {`,
          `${i2}const sock = m?.Socket;`,
          `${i2}const proto = sock ? Object.getPrototypeOf(sock) : null;`,
          `${i2}for (const fn of ['logout', 'clearCredentialsAndStoredData']) {`,
          `${i3}wrapFn(proto, fn, \`SocketProto.\${fn}\`);`,
          `${i3}wrapFn(sock, fn, \`Socket.\${fn}\`);`,
          `${i2}}`,
          `${i1}});`,
          `${indent}}`,
          match,
        ].join('\n')
      );
    });
    changed = true;
  }

  // Prevent Chromium crash-recovery from reopening stale web.whatsapp.com tabs alongside page[0],
  // which causes WAWebAppMutex local takeover races ("[storage] closed due to take over").
  const launchCleanupRegex =
    /([ \t]*)browserArgs\.push\('--disable-blink-features=AutomationControlled'\);\r?\n\r?\n[ \t]*browser = await puppeteer\.launch\(\{\r?\n[ \t]*\.\.\.puppeteerOpts,\r?\n[ \t]*args: browserArgs,\r?\n[ \t]*\}\);\r?\n[ \t]*page = \(await browser\.pages\(\)\)\[0\];/;
  if (!content.includes('_clearChromiumCrashState') && launchCleanupRegex.test(content)) {
    content = content.replace(launchCleanupRegex, (_, indent) => {
      const i1 = `${indent}    `;
      const i2 = `${indent}        `;
      return [
        `${indent}browserArgs.push('--disable-blink-features=AutomationControlled');`,
        `${indent}for (const flag of ['--disable-session-crashed-bubble', '--hide-crash-restore-bubble']) {`,
        `${i1}if (!browserArgs.includes(flag)) browserArgs.push(flag);`,
        `${indent}}`,
        `${indent}// _clearChromiumCrashState: clear stale Chromium tab-restore session files before launch`,
        `${indent}if (puppeteerOpts?.userDataDir) {`,
        `${i1}const fsMod = require('fs');`,
        `${i1}const pathMod = require('path');`,
        `${i1}const defaultDir = pathMod.join(puppeteerOpts.userDataDir, 'Default');`,
        `${i1}for (const entry of ['Sessions', 'Current Session', 'Current Tabs', 'Last Session', 'Last Tabs']) {`,
        `${i2}try { fsMod.rmSync(pathMod.join(defaultDir, entry), { recursive: true, force: true }); } catch (_) {}`,
        `${i1}}`,
        `${i1}const prefsFile = pathMod.join(defaultDir, 'Preferences');`,
        `${i1}try {`,
        `${i2}if (fsMod.existsSync(prefsFile)) {`,
        `${i2}    const prefs = JSON.parse(fsMod.readFileSync(prefsFile, 'utf8'));`,
        `${i2}    if (prefs && typeof prefs === 'object') {`,
        `${i2}        if (!prefs.profile || typeof prefs.profile !== 'object') prefs.profile = {};`,
        `${i2}        if (prefs.profile.exit_type !== 'Normal' || prefs.profile.exited_cleanly !== true) {`,
        `${i2}            prefs.profile.exit_type = 'Normal';`,
        `${i2}            prefs.profile.exited_cleanly = true;`,
        `${i2}            fsMod.writeFileSync(prefsFile, JSON.stringify(prefs), 'utf8');`,
        `${i2}        }`,
        `${i2}    }`,
        `${i2}}`,
        `${i1}} catch (_) {}`,
        `${indent}}`,
        ``,
        `${indent}browser = await puppeteer.launch({`,
        `${i1}...puppeteerOpts,`,
        `${i1}args: browserArgs,`,
        `${indent}});`,
        `${indent}const pages = await browser.pages();`,
        `${indent}page = pages[0] || (await browser.newPage());`,
        `${indent}for (const extraPage of pages.slice(1)) {`,
        `${i1}await extraPage.close().catch(() => {});`,
        `${indent}}`,
      ].join('\n');
    });
    changed = true;
  }

  // Register early evaluateOnNewDocument guards BEFORE page.goto() so they run ahead of WA Web's
  // offline-resume startup on initial launch and every subsequent reload:
  // 1) Guard _processMultipleMessages against unauthored status@broadcast notifications
  //    (StatusCollection.find(undefined) -> called find without an id -> web_fail_offline_resume)
  //    and catch non-fatal per-chat DB restore errors in offline-resume.
  // 2) Suppress unprompted WAWebCanonicalReload / WAWebAutoUpdaterUtils auto-reloads.
  const evalOnNewDocAnchorRegex =
    /([ \t]*if \(this\.options\.evalOnNewDoc !== undefined\) \{\r?\n[ \t]*await page\.evaluateOnNewDocument\(this\.options\.evalOnNewDoc\);\r?\n[ \t]*\})/;
  if (!content.includes('__openwaPersistenceGuardV1') && evalOnNewDocAnchorRegex.test(content)) {
    content = content.replace(evalOnNewDocAnchorRegex, (match) => {
      const m = match.match(/^([ \t]*)/);
      const indent = m ? m[1] : '        ';
      const i1 = `${indent}    `;
      const i2 = `${indent}        `;
      const i3 = `${indent}            `;
      const i4 = `${indent}                `;
      return (
        match +
        '\n\n' +
        [
          `${indent}if (true) {`,
          `${i1}// __openwaPersistenceGuardV1`,
          `${i1}await page.evaluateOnNewDocument(() => {`,
          `${i2}if (window.__openwaPersistenceGuardV1) return;`,
          `${i2}window.__openwaPersistenceGuardV1 = true;`,
          `${i2}const guardLog = (msg) => {`,
          `${i3}if (typeof window.onWADiagEvent === 'function') {`,
          `${i4}try { window.onWADiagEvent('Guard', msg); return; } catch (_) {}`,
          `${i3}}`,
          `${i3}console.warn(msg);`,
          `${i2}};`,
          `${i2}const TARGET_MODS = new Set([`,
          `${i3}'WAWebProcessMultipleMsgsAction',`,
          `${i3}'WAWebCanonicalReload',`,
          `${i3}'WAWebAutoUpdaterUtils',`,
          `${i3}'WAWebUpdater',`,
          `${i2}]);`,
          `${i2}const patchModuleExports = (modName, exp) => {`,
          `${i3}if (!exp || (typeof exp !== 'object' && typeof exp !== 'function')) return;`,
          `${i3}if (modName === 'WAWebProcessMultipleMsgsAction' && typeof exp._processMultipleMessages === 'function' && !exp._processMultipleMessages.__openwaGuarded) {`,
          `${i4}const origPMM = exp._processMultipleMessages;`,
          `${i4}const guardedPMM = function (arg, ...rest) {`,
          `${i4}    try {`,
          `${i4}        if (arg && Array.isArray(arg.msgObjs)) {`,
          `${i4}            const chatId = arg.chatId;`,
          `${i4}            const isStatusChat = Boolean(chatId && (typeof chatId.isStatus === 'function' ? chatId.isStatus() : (chatId._serialized || String(chatId)) === 'status@broadcast'));`,
          `${i4}            if (isStatusChat) {`,
          `${i4}                const filtered = arg.msgObjs.filter((m) => {`,
          `${i4}                    if (!m) return false;`,
          `${i4}                    const isStatusMsg = Boolean(m.id?.remote?.isStatus?.() || String(m.id?.remote || m.from || '') === 'status@broadcast' || isStatusChat);`,
          `${i4}                    return !(isStatusMsg && !m.id?.fromMe && m.author == null);`,
          `${i4}                });`,
          `${i4}                if (filtered.length !== arg.msgObjs.length) {`,
          `${i4}                    guardLog(\`[OpenWA Guard] Skipped \${arg.msgObjs.length - filtered.length} unauthored status@broadcast message(s) (origin=\${arg.processMessageOrigin || 'unknown'})\`);`,
          `${i4}                    if (filtered.length === 0) return Promise.resolve([]);`,
          `${i4}                    arg = { ...arg, msgObjs: filtered };`,
          `${i4}                }`,
          `${i4}            }`,
          `${i4}        }`,
          `${i4}    } catch (_) {}`,
          `${i4}    const out = origPMM.call(this, arg, ...rest);`,
          `${i4}    const origin = arg && arg.processMessageOrigin;`,
          `${i4}    if ((origin === 'loadLastMessagesFromDb' || origin === 'restoreMessagesForChat' || origin === 'processPreviewMessageInChat') && out && typeof out.then === 'function') {`,
          `${i4}        return out.catch((err) => {`,
          `${i4}            guardLog(\`[OpenWA Guard] Suppressed non-fatal offline-resume error (\${origin}): \${err?.message || err}\`);`,
          `${i4}            return [];`,
          `${i4}        });`,
          `${i4}    }`,
          `${i4}    return out;`,
          `${i4}};`,
          `${i4}guardedPMM.__openwaGuarded = true;`,
          `${i4}try { exp._processMultipleMessages = guardedPMM; } catch (_) {}`,
          `${i3}}`,
          `${i3}if (modName === 'WAWebCanonicalReload' && typeof exp.scheduleCanonicalReload === 'function' && !exp.scheduleCanonicalReload.__openwaGuarded) {`,
          `${i4}const guardedCanon = function () {`,
          `${i4}    guardLog('[OpenWA Guard] Suppressed canonical recovery auto-reload');`,
          `${i4}    return Promise.resolve();`,
          `${i4}};`,
          `${i4}guardedCanon.__openwaGuarded = true;`,
          `${i4}try { exp.scheduleCanonicalReload = guardedCanon; } catch (_) {}`,
          `${i3}}`,
          `${i3}if (modName === 'WAWebAutoUpdaterUtils' && typeof exp.autoRefreshWhenHidden === 'function' && !exp.autoRefreshWhenHidden.__openwaGuarded) {`,
          `${i4}const guardedAutoRefresh = function () {`,
          `${i4}    guardLog('[OpenWA Guard] Suppressed mixed-revision autoRefreshWhenHidden');`,
          `${i4}    return Promise.resolve();`,
          `${i4}};`,
          `${i4}guardedAutoRefresh.__openwaGuarded = true;`,
          `${i4}try { exp.autoRefreshWhenHidden = guardedAutoRefresh; } catch (_) {}`,
          `${i3}}`,
          `${i3}if (modName === 'WAWebUpdater' && exp.Updater && !exp.Updater.__openwaUpdaterWrapped) {`,
          `${i4}exp.Updater.__openwaUpdaterWrapped = true;`,
          `${i4}for (const fnName of ['restart', '_doRestart', 'update']) {`,
          `${i4}    if (typeof exp.Updater[fnName] === 'function') {`,
          `${i4}        const origU = exp.Updater[fnName];`,
          `${i4}        exp.Updater[fnName] = function (...uArgs) {`,
          `${i4}            try {`,
          `${i4}                const detail = fnName === 'update' ? JSON.stringify(uArgs[0] || {}) : '';`,
          `${i4}                const stk = (new Error().stack || '').split('\\n').slice(1, 5).join(' | ');`,
          `${i4}                guardLog(\`[Updater.\${fnName}] \${detail} \${stk}\`);`,
          `${i4}            } catch (_) {}`,
          `${i4}            return origU.apply(this, uArgs);`,
          `${i4}        };`,
          `${i4}    }`,
          `${i4}}`,
          `${i3}}`,
          `${i2}};`,
          `${i2}const wrapDefine = (origD) => {`,
          `${i3}if (typeof origD !== 'function' || origD.__openwaIntercepted) return origD;`,
          `${i3}const wrappedD = function (id, deps, factory, ...rest) {`,
          `${i4}if (TARGET_MODS.has(id) && typeof factory === 'function' && !factory.__openwaWrappedFactory) {`,
          `${i4}    const origFactory = factory;`,
          `${i4}    const wrappedFactory = function (a, b, c, d, e, f, g, h) {`,
          `${i4}        const res = origFactory.apply(this, arguments);`,
          `${i4}        try {`,
          `${i4}            for (const cand of [g, f, f?.exports, e?.exports]) {`,
          `${i4}                if (cand && (typeof cand === 'object' || typeof cand === 'function')) patchModuleExports(id, cand);`,
          `${i4}            }`,
          `${i4}        } catch (_) {}`,
          `${i4}        return res;`,
          `${i4}    };`,
          `${i4}    wrappedFactory.__openwaWrappedFactory = true;`,
          `${i4}    factory = wrappedFactory;`,
          `${i4}}`,
          `${i4}return origD.call(this, id, deps, factory, ...rest);`,
          `${i3}};`,
          `${i3}wrappedD.__openwaIntercepted = true;`,
          `${i3}return wrappedD;`,
          `${i2}};`,
          `${i2}let currentD = typeof window.__d === 'function' ? wrapDefine(window.__d) : window.__d;`,
          `${i2}try {`,
          `${i3}Object.defineProperty(window, '__d', {`,
          `${i4}configurable: true,`,
          `${i4}enumerable: true,`,
          `${i4}get() { return currentD; },`,
          `${i4}set(nextD) { currentD = typeof nextD === 'function' ? wrapDefine(nextD) : nextD; },`,
          `${i3}});`,
          `${i2}} catch (_) {}`,
          `${i1}});`,
          `${indent}}`,
        ].join('\n')
      );
    });
    changed = true;
  }

  // Attach non-intrusive CDP console/exception diagnostics for Web Workers (webworker_v1/v4/sw.js)
  // so backend worker errors inside WAWebStartBackend / SyncBootstrap / Storage surface in logs.
  const pupBrowserAnchorRegex = /([ \t]*this\.pupBrowser = browser;\r?\n[ \t]*this\.pupPage = page;)/;
  if (!content.includes('_workerDiagAttached') && pupBrowserAnchorRegex.test(content)) {
    content = content.replace(pupBrowserAnchorRegex, (match) => {
      const m = match.match(/^([ \t]*)/);
      const indent = m ? m[1] : '        ';
      const i1 = `${indent}    `;
      const i2 = `${indent}        `;
      const i3 = `${indent}            `;
      return (
        match +
        '\n' +
        [
          `${indent}if (!this._workerDiagAttached) {`,
          `${i1}this._workerDiagAttached = true;`,
          `${i1}const attachTargetDiag = async (target) => {`,
          `${i2}try {`,
          `${i3}const tType = target?.type?.();`,
          `${i3}const tUrl = target?.url?.() || '';`,
          `${i3}if (!tType || tType === 'page' || tType === 'browser') return;`,
          `${i3}if (tUrl && !tUrl.includes('whatsapp')) return;`,
          `${i3}const session = await target.createCDPSession();`,
          `${i3}await session.send('Runtime.enable').catch(() => {});`,
          `${i3}const pushWorkerDiag = (tag, detail) => {`,
          `${i3}    try {`,
          `${i3}        if (!Array.isArray(this._waDiagLogs)) this._waDiagLogs = [];`,
          `${i3}        const msg = \`[worker:\${tType}] [\${tag}] \${String(detail || '').slice(0, 320)}\`;`,
          `${i3}        this._waDiagLogs.push(\`\${new Date().toISOString()} \${msg}\`);`,
          `${i3}        if (this._waDiagLogs.length > 40) this._waDiagLogs.shift();`,
          `${i3}        console.warn(\`[Client Worker Diag] \${msg}\`);`,
          `${i3}    } catch (_) {}`,
          `${i3}};`,
          `${i3}session.on('Runtime.consoleAPICalled', (ev) => {`,
          `${i3}    try {`,
          `${i3}        const txt = (ev.args || [])`,
          `${i3}            .map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type || '')))`,
          `${i3}            .join(' ');`,
          `${i3}        if (`,
          `${i3}            ev.type === 'error' ||`,
          `${i3}            ev.type === 'warning' ||`,
          `${i3}            /logout|salt|offline|resume|chat|storage|fatal|companion|adv|syncd|history|bootstrap|enc_salt|ws2:|bridge|client_fatal|timer|timeout|web_fail|unregistered|dbInit/i.test(txt)`,
          `${i3}        ) {`,
          `${i3}            pushWorkerDiag(\`console.\${ev.type}\`, txt);`,
          `${i3}        }`,
          `${i3}    } catch (_) {}`,
          `${i3}});`,
          `${i3}session.on('Runtime.exceptionThrown', (ev) => {`,
          `${i3}    try {`,
          `${i3}        const d = ev?.exceptionDetails;`,
          `${i3}        const msg = d?.exception?.description || d?.text || 'exceptionThrown';`,
          `${i3}        pushWorkerDiag('exception', msg);`,
          `${i3}    } catch (_) {}`,
          `${i3}});`,
          `${i2}} catch (_) {}`,
          `${i1}};`,
          `${i1}browser.on('targetcreated', (target) => { void attachTargetDiag(target); });`,
          `${i1}for (const target of browser.targets()) { void attachTargetDiag(target); }`,
          `${indent}}`,
        ].join('\n')
      );
    });
    changed = true;
  }

  // Guard framenavigated LOGOUT handling against concurrent/double execution during reloads.
  const logoutGuardRegex =
    /([ \t]*)(if \(frame\.url\(\)\.includes\('post_logout=1'\) \|\| this\.lastLoggedOut\) \{\r?\n)([ \t]*const diagSummary =)/;
  if (!content.includes('_handlingLogout') && logoutGuardRegex.test(content)) {
    content = content.replace('this._injectPromise = null;', 'this._injectPromise = null;\n        this._handlingLogout = false;');
    content = content.replace(logoutGuardRegex, (_, indent, ifLine, diagLine) => {
      const innerIndent = `${indent}    `;
      return (
        `${indent}${ifLine}` +
        `${innerIndent}if (this._handlingLogout) {\n` +
        `${innerIndent}    return;\n` +
        `${innerIndent}}\n` +
        `${innerIndent}this._handlingLogout = true;\n` +
        `${innerIndent}this.lastLoggedOut = false;\n` +
        `${diagLine}`
      );
    });
    changed = true;
  }

  // Add an in-browser timeout around getProfilePicUrl so system/unreachable JIDs never stall CDP for 180s.
  const profilePicRegex =
    /([ \t]*)async getProfilePicUrl\(contactId\) \{\r?\n([ \t]*)const profilePic = await this\.pupPage\.evaluate\(async \(contactId\) => \{\r?\n[ \t]*try \{\r?\n[ \t]*const chat = await window\.WWebJS\.getChat\(contactId\);\r?\n[ \t]*return await window\r?\n[ \t]*\.require\('WAWebContactProfilePicThumbBridge'\)\r?\n[ \t]*\.requestProfilePicFromServer\(chat\);\r?\n[ \t]*\} catch \(err\) \{\r?\n[ \t]*if \(err\.name === 'ServerStatusCodeError'\) return undefined;\r?\n[ \t]*throw err;\r?\n[ \t]*\}\r?\n[ \t]*\}, contactId\);/;
  if (!content.includes('PROFILE_PIC_TIMEOUT_MS') && profilePicRegex.test(content)) {
    content = content.replace(profilePicRegex, (_, mIndent, bodyIndent) => {
      const i2 = `${bodyIndent}    `;
      const i3 = `${i2}    `;
      return [
        `${mIndent}async getProfilePicUrl(contactId) {`,
        `${bodyIndent}const PROFILE_PIC_TIMEOUT_MS = 7000;`,
        `${bodyIndent}const profilePic = await this.pupPage.evaluate(async (contactId, timeoutMs) => {`,
        `${i2}let timer;`,
        `${i2}const fetchPromise = (async () => {`,
        `${i3}const chat = await window.WWebJS.getChat(contactId);`,
        `${i3}return await window`,
        `${i3}    .require('WAWebContactProfilePicThumbBridge')`,
        `${i3}    .requestProfilePicFromServer(chat);`,
        `${i2}})();`,
        `${i2}const timeoutPromise = new Promise((resolve) => {`,
        `${i3}timer = setTimeout(() => {`,
        `${i3}    fetchPromise.catch(() => {});`,
        `${i3}    resolve(undefined);`,
        `${i3}}, timeoutMs);`,
        `${i2}});`,
        `${i2}try {`,
        `${i3}return await Promise.race([fetchPromise, timeoutPromise]);`,
        `${i2}} catch (err) {`,
        `${i3}if (err.name === 'ServerStatusCodeError') return undefined;`,
        `${i3}throw err;`,
        `${i2}} finally {`,
        `${i3}clearTimeout(timer);`,
        `${i2}}`,
        `${bodyIndent}}, contactId, PROFILE_PIC_TIMEOUT_MS);`,
      ].join('\n');
    });
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(clientJsPath, content, 'utf8');
    console.log('Applied Client.js compatibility and session-persistence patches');
  }
}

const remoteWebCachePath = path.join(DEFAULT_WWJS, 'src/webCache/RemoteWebCache.js');
if (fs.existsSync(remoteWebCachePath)) {
  const existing = fs.readFileSync(remoteWebCachePath, 'utf8');
  const nl = existing.includes('\r\n') ? '\r\n' : '\n';
  if (!existing.includes('OPENWA_DATA_DIR')) {
    const cleanRemoteWebCache = [
      "const fs = require('fs');",
      "const path = require('path');",
      "const fetch = require('node-fetch');",
      "const { WebCache, VersionResolveError } = require('./WebCache');",
      '',
      '/**',
      ' * RemoteWebCache - Fetches a WhatsApp Web version index from a remote server',
      ' * @param {object} options - options',
      ' * @param {string} options.remotePath - Endpoint that should be used to fetch the version index. Use {version} as a placeholder for the version number.',
      " * @param {boolean} options.strict - If true, will throw an error if the requested version can't be fetched. If false, will resolve to the latest version. Defaults to false.",
      ' */',
      'class RemoteWebCache extends WebCache {',
      '    constructor(options = {}) {',
      '        super();',
      '',
      '        if (!options.remotePath)',
      '            throw new Error(',
      "                'webVersionCache.remotePath is required when using the remote cache',",
      '            );',
      '        this.remotePath = options.remotePath;',
      '        this.strict = options.strict || false;',
      '    }',
      '',
      '    async resolve(version) {',
      "        const safeVersion = String(version || '').replace(/[^0-9A-Za-z._-]/g, '');",
      '        if (safeVersion) {',
      '            const localCandidates = [',
      "                process.env.OPENWA_DATA_DIR ? path.join(process.env.OPENWA_DATA_DIR, 'wa-version-cache', `${safeVersion}.html`) : '',",
      "                path.join(process.cwd(), 'wa-version-cache', `${safeVersion}.html`),",
      "                path.join(process.cwd(), '.wwebjs_cache', `${safeVersion}.html`),",
      "                path.resolve(__dirname, '../../../..', 'wa-version-cache', `${safeVersion}.html`),",
      "                path.resolve(__dirname, '../../../../..', 'build', 'cache', 'wa-version', `${safeVersion}.html`),",
      '            ].filter(Boolean);',
      '            for (const candidate of localCandidates) {',
      '                try {',
      '                    if (fs.existsSync(candidate)) {',
      "                        const html = fs.readFileSync(candidate, 'utf8');",
      '                        if (html && html.length > 10000) return html;',
      '                    }',
      '                } catch {}',
      '            }',
      '        }',
      "        const remotePath = this.remotePath.replace('{version}', version);",
      '',
      '        try {',
      '            const cachedRes = await fetch(remotePath);',
      '            if (cachedRes.ok) {',
      '                const html = await cachedRes.text();',
      '                if (safeVersion && html && html.length > 10000) {',
      '                    const persistRoot = process.env.OPENWA_DATA_DIR || process.cwd();',
      "                    const persistDir = path.join(persistRoot, 'wa-version-cache');",
      '                    try {',
      '                        fs.mkdirSync(persistDir, { recursive: true });',
      "                        fs.writeFileSync(path.join(persistDir, `${safeVersion}.html`), html, 'utf8');",
      '                    } catch {}',
      '                }',
      '                return html;',
      '            }',
      '        } catch (err) {',
      '            console.error(`Error fetching version ${version} from remote`, err);',
      '        }',
      '',
      '        if (this.strict)',
      '            throw new VersionResolveError(',
      "                `Couldn't load version ${version} from the archive`,",
      '            );',
      '        return null;',
      '    }',
      '',
      '    async persist() {',
      '        // Nothing to do here',
      '    }',
      '}',
      '',
      'module.exports = RemoteWebCache;',
      '',
    ].join(nl);
    fs.writeFileSync(remoteWebCachePath, cleanRemoteWebCache, 'utf8');
    console.log('Applied persistent local cache patch to RemoteWebCache.js');
  }
}

