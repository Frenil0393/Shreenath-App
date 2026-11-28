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

  const oldInitOrder = '        await this.authStrategy.afterBrowserInitialized();\n        await this.initWebVersionCache();';
  const oldInitOrderCrlf = oldInitOrder.replace(/\n/g, '\r\n');
  if (!content.includes('page.setBypassServiceWorker(true)')) {
    if (content.includes(oldInitOrderCrlf)) {
      content = content.replace(
        oldInitOrderCrlf,
        '        await page.setBypassServiceWorker(true);\r\n' + oldInitOrderCrlf
      );
      changed = true;
    } else if (content.includes(oldInitOrder)) {
      content = content.replace(
        oldInitOrder,
        '        await page.setBypassServiceWorker(true);\n' + oldInitOrder
      );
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

  if (changed) {
    fs.writeFileSync(clientJsPath, content, 'utf8');
    console.log('Applied Client.js compatibility and session-persistence patches');
  }
}

const remoteWebCachePath = path.join(DEFAULT_WWJS, 'src/webCache/RemoteWebCache.js');
if (fs.existsSync(remoteWebCachePath)) {
  let content = fs.readFileSync(remoteWebCachePath, 'utf8');
  const nl = content.includes('\r\n') ? '\r\n' : '\n';
  if (content.includes("path.resolve(__dirname, '../../../..', 'build', 'cache'")) {
    content = content.replace(
      "path.resolve(__dirname, '../../../..', 'build', 'cache', 'wa-version', `${safeVersion}.html`),",
      [
        "path.resolve(__dirname, '../../../..', 'wa-version-cache', `${safeVersion}.html`),",
        "                path.resolve(__dirname, '../../../../..', 'build', 'cache', 'wa-version', `${safeVersion}.html`),",
      ].join(nl + '                ').replace(/^/, ''),
    );
    fs.writeFileSync(remoteWebCachePath, content, 'utf8');
    console.log('Updated local bundled fallback paths in RemoteWebCache.js');
  } else if (!content.includes('wa-version-cache')) {
    const headerAnchor = "const fetch = require('node-fetch');";
    const resolveAnchor = '    async resolve(version) {';
    if (content.includes(headerAnchor) && content.includes(resolveAnchor)) {
      content = content.replace(
        headerAnchor,
        `const fs = require('fs');${nl}const path = require('path');${nl}${headerAnchor}`,
      );
      const localLookup = [
        '        const safeVersion = String(version || \'\').replace(/[^0-9A-Za-z._-]/g, \'\');',
        '        if (safeVersion) {',
        '            const localCandidates = [',
        '                path.join(process.cwd(), \'wa-version-cache\', `${safeVersion}.html`),',
        '                path.join(process.cwd(), \'.wwebjs_cache\', `${safeVersion}.html`),',
        '                path.resolve(__dirname, \'../../../..\', \'wa-version-cache\', `${safeVersion}.html`),',
        '                path.resolve(__dirname, \'../../../../..\', \'build\', \'cache\', \'wa-version\', `${safeVersion}.html`),',
        '            ];',
        '            for (const candidate of localCandidates) {',
        '                try {',
        '                    if (fs.existsSync(candidate)) {',
        '                        const html = fs.readFileSync(candidate, \'utf8\');',
        '                        if (html && html.length > 10000) return html;',
        '                    }',
        '                } catch {}',
        '            }',
        '        }',
      ].join(nl);
      content = content.replace(resolveAnchor, `${resolveAnchor}${nl}${localLookup}`);
      fs.writeFileSync(remoteWebCachePath, content, 'utf8');
      console.log('Applied local bundled fallback patch to RemoteWebCache.js');
    }
  }
}

