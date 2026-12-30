#!/usr/bin/env node
// Verifica o script bloqueador JÁ MONTADO, exatamente como o iPhone o
// recebe: mesmo CSS do filters.txt, escapado do mesmo jeito que o
// BlockerScript.swift faz (JSON). Lição da v1.9 Android: testar o
// arquivo solto não basta; tem que testar o script final.
//
// Uso: node scripts/verificar-script.js
// Sai com código 0 se tudo passar, 1 se algo falhar.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const os = require('os');

const root = path.join(__dirname, '..');
const template = fs.readFileSync(
  path.join(root, 'VideoLivre', 'inject.js'), 'utf8');
const filters = fs.readFileSync(
  path.join(root, 'VideoLivre', 'filters.txt'), 'utf8');

// --- Montagem igual à do Swift ---------------------------------------
function cosmeticCSS(text) {
  let css = '';
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('C ')) continue;
    const selector = t.slice(2).trim();
    if (selector) css += selector + '{display:none!important}\n';
  }
  return css;
}
const css = cosmeticCSS(filters);
const selectorCount = (css.match(/\{display:none!important\}/g) || []).length;
// JSON.stringify escapa quebras de linha/aspas/barras, igual ao
// JSONSerialization do Swift (e ao JSONObject.quote do Android).
const assembled = template.replace('__VL_CSS__', JSON.stringify(css));

let failures = 0;
function check(name, ok) {
  console.log((ok ? 'OK   ' : 'FALHA') + ' ' + name);
  if (!ok) failures++;
}

// 1) Sintaxe do script montado (node --check de verdade).
const tmp = path.join(os.tmpdir(), 'video-livre-script-montado.js');
fs.writeFileSync(tmp, assembled);
try {
  execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
  check('node --check no script montado (' + selectorCount +
        ' seletores CSS escapados)', true);
} catch (e) {
  check('node --check no script montado', false);
  console.log(String(e.stderr || e));
}

// 2) Execução simulada numa página do YouTube.
function makeSandbox(hostname) {
  const intervals = [];
  const documentStub = {
    documentElement: {
      setAttribute() {},
      appendChild() {}
    },
    body: { style: {} },
    head: { appendChild() {} },
    hidden: false,
    visibilityState: 'visible',
    hasFocus() { return false; },
    getElementById() { return null; },
    createElement() { return { id: '', textContent: '' }; },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  class FakeXHR {}
  Object.defineProperty(FakeXHR.prototype, 'response', {
    configurable: true, get() { return null; }
  });
  Object.defineProperty(FakeXHR.prototype, 'responseText', {
    configurable: true, get() { return ''; }
  });
  FakeXHR.prototype.open = function () {};
  FakeXHR.prototype.send = function () {};

  const sandbox = {
    console,
    document: documentStub,
    navigator: {},
    location: { hostname, search: '?v=abc123', replace() {} },
    XMLHttpRequest: FakeXHR,
    URLSearchParams,
    TextEncoder, TextDecoder,
    Headers, Response,
    sessionStorage: { getItem() { return null; }, setItem() {} },
    setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval() {},
    fetch() { return Promise.reject(new Error('sem rede na simulação')); }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  return { sandbox, intervals };
}

function runIn(sandbox) {
  new vm.Script(assembled).runInContext(sandbox);
}

// --- Em youtube.com: o bloqueador tem que agir -----------------------
{
  const { sandbox } = makeSandbox('m.youtube.com');
  runIn(sandbox);
  check('script instala em m.youtube.com', sandbox.__vlInstalled === true);

  // JSON.parse de resposta do player: anúncio sai, vídeo fica.
  const raw = JSON.stringify({
    videoDetails: { title: 'Vídeo de teste', videoId: 'abc123' },
    adPlacements: [{ adPlacementRenderer: {} }],
    adSlots: [{ adSlotRenderer: {} }],
    playerAds: [{ adBreakRenderer: {} }],
    streamingData: { formats: [{ itag: 18 }] },
    contents: [
      { promotedVideoRenderer: { title: 'anúncio' } },
      { videoRenderer: { title: 'vídeo de verdade' } }
    ]
  });
  const sJSON = vm.runInContext('JSON', sandbox);
  const parsed = sJSON.parse(raw);
  check('adPlacements renomeado para no_ads',
        !('adPlacements' in parsed) && 'no_ads' in parsed);
  check('adSlots renomeado para no_ads',
        !('adSlots' in parsed));
  check('playerAds removido', !('playerAds' in parsed));
  check('vídeo promovido removido da lista',
        parsed.contents.length === 1 &&
        parsed.contents[0].videoRenderer.title === 'vídeo de verdade');
  check('dados do vídeo intactos',
        parsed.videoDetails.title === 'Vídeo de teste' &&
        parsed.streamingData.formats[0].itag === 18);

  // ytInitialPlayerResponse: limpo no instante da definição.
  sandbox.ytInitialPlayerResponse = {
    videoDetails: { title: 'Primeiro vídeo' },
    adPlacements: [1], playerAds: [2]
  };
  check('ytInitialPlayerResponse limpo ao definir (primeiro vídeo)',
        !('adPlacements' in sandbox.ytInitialPlayerResponse) &&
        !('playerAds' in sandbox.ytInitialPlayerResponse) &&
        sandbox.ytInitialPlayerResponse.videoDetails.title ===
          'Primeiro vídeo');

  // Pedido do player: sem sinais de anúncio, marcado sem anúncio.
  const request = sJSON.stringify({
    context: { client: { clientName: 'WEB' }, adSignalsInfo: { x: 1 } },
    adSignalsInfo: { y: 2 },
    playbackContext: { contentPlaybackContext: {} },
    videoId: 'abc123'
  });
  const req = JSON.parse(request);
  check('pedido do player sem adSignalsInfo',
        !('adSignalsInfo' in req) && !('adSignalsInfo' in req.context));
  check('pedido marcado isInlinePlaybackNoAd',
        req.playbackContext.contentPlaybackContext
          .isInlinePlaybackNoAd === true);
}

// --- No login do Google: nada pode ser tocado ------------------------
{
  const { sandbox } = makeSandbox('accounts.google.com');
  const sJSON = vm.runInContext('JSON', sandbox);
  const parseBefore = sJSON.parse;
  runIn(sandbox);
  check('script NÃO instala em accounts.google.com (login limpo)',
        sandbox.__vlInstalled === undefined &&
        sJSON.parse === parseBefore);
  const data = sJSON.parse('{"adPlacements":[1],"playerAds":[2]}');
  check('dados intactos fora do YouTube',
        'adPlacements' in data && 'playerAds' in data);
}

console.log(failures === 0
  ? '\nTudo certo: script montado válido e limpando anúncios.'
  : '\n' + failures + ' verificação(ões) falharam.');
process.exit(failures === 0 ? 0 : 1);
