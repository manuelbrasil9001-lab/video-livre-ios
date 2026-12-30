// Vídeo Livre iOS - script injetado nas páginas do YouTube (WKUserScript,
// documentStart). Base: script da v1.9 Android, com duas adaptações:
// guarda por hostname (nada roda fora de youtube.com, nem no login do
// Google) e ponte de reprodução via webkit.messageHandlers.
// 1) Remove os campos de anúncio das respostas do player (json-prune,
//    a mesma ideia do filtro do uBlock Origin).
// 2) Esconde banners e vídeos promovidos (CSS cosmético).
// 3) Se um anúncio de vídeo escapar, pula ele automaticamente.
// 4) Modo escuro e áudio em segundo plano (a página não "vê" que foi minimizada).
// 5) Avisa o app quando o vídeo está tocando (notificação de reprodução).
(function () {
  'use strict';
  // Segurança: só atua em youtube.com. Nas páginas de login do Google
  // (accounts.google.com) o script sai sem tocar em nada.
  if (!/(^|\.)youtube\.com$/.test(location.hostname)) return;
  var CSS = __VL_CSS__;

  function applyCssAndDark() {
    try {
      document.documentElement.setAttribute('dark', '');
      if (document.body) document.body.style.background = '#0f0f0f';
      var st = document.getElementById('vl-style');
      if (!st) {
        st = document.createElement('style');
        st.id = 'vl-style';
        (document.head || document.documentElement).appendChild(st);
      }
      if (st.textContent !== CSS) st.textContent = CSS;
    } catch (e) {}
  }
  applyCssAndDark();

  if (window.__vlInstalled) return;
  window.__vlInstalled = true;

  // ---- Modo escuro + segundo plano -------------------------------------
  try {
    Object.defineProperty(document, 'hidden', { get: function () { return false; } });
    Object.defineProperty(document, 'visibilityState', { get: function () { return 'visible'; } });
    document.hasFocus = function () { return true; };
    // Impede o player de receber o aviso de "página escondida" e pausar.
    ['visibilitychange', 'webkitvisibilitychange'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        e.stopImmediatePropagation();
      }, true);
    });
  } catch (e) {}

  // Un service worker puede servir página/respuestas viejas saltando la
  // limpieza. Lo desregistramos; el CSP de la página además lo bloquea.
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (reg) { try { reg.unregister(); } catch (e) {} });
      }).catch(function () {});
    }
  } catch (e) {}

  // ---- Limpeza dos dados do player (anúncios) ---------------------------
  var AD_KEYS = {
    playerAds: 1,
    adBreakHeartbeatParams: 1, adBreakParams: 1
  };
  // As regras atuais do uBlock renomeiam estes campos para "no_ads" em vez
  // de apagá-los: o player não reconhece o nome e não mostra anúncio,
  // sem estranhar a falta do campo.
  var RENAME_KEYS = { adPlacements: 1, adSlots: 1 };
  var AD_RENDERERS = {
    promotedVideoRenderer: 1, adSlotRenderer: 1, inFeedAdLayoutRenderer: 1,
    displayAdRenderer: 1, promotedSparklesWebRenderer: 1,
    mealbarPromoRenderer: 1, companionAdRenderer: 1,
    bannerPromoRenderer: 1, backgroundPromoRenderer: 1,
    statementBannerRenderer: 1, promotedSparklesTextSearchRenderer: 1
  };
  // Pila de recursión (no memoria permanente): si YouTube agrega los campos
  // de anuncio a un objeto ya revisado, la próxima limpieza lo vuelve a ver.
  var pruneStack = [];

  function prune(obj, depth) {
    if (!obj || typeof obj !== 'object' || depth > 60) return obj;
    if (pruneStack.indexOf(obj) !== -1) return obj;
    pruneStack.push(obj);
    try {
      if (Array.isArray(obj)) {
        for (var i = obj.length - 1; i >= 0; i--) {
          var item = obj[i];
          if (item && typeof item === 'object') {
            var isAd = false;
            for (var k in item) {
              if (AD_RENDERERS[k]) { isAd = true; break; }
            }
            if (isAd) { obj.splice(i, 1); continue; }
            prune(item, depth + 1);
          }
        }
      } else {
        for (var key in obj) {
          if (RENAME_KEYS[key]) {
            try { obj.no_ads = obj[key]; delete obj[key]; } catch (e) {}
            continue;
          }
          if (AD_KEYS[key]) { try { delete obj[key]; } catch (e) {} continue; }
          prune(obj[key], depth + 1);
        }
      }
    } catch (e) {}
    pruneStack.pop();
    return obj;
  }

  function looksLikeAdData(text) {
    return typeof text === 'string' && (
      text.indexOf('adPlacements') !== -1 ||
      text.indexOf('playerAds') !== -1 ||
      text.indexOf('adSlots') !== -1 ||
      text.indexOf('promotedVideoRenderer') !== -1 ||
      text.indexOf('adSlotRenderer') !== -1 ||
      text.indexOf('inFeedAdLayoutRenderer') !== -1 ||
      text.indexOf('adBreakParams') !== -1 ||
      text.indexOf('adBreakHeartbeatParams') !== -1
    );
  }

  // JSON.parse: pega os dados embutidos e respostas da API interna.
  try {
    var origParse = JSON.parse;
    JSON.parse = function (text) {
      var result = origParse.apply(this, arguments);
      try {
        if (looksLikeAdData(text)) prune(result, 0);
      } catch (e) {}
      return result;
    };
  } catch (e) {}

  function isYouTubeRequest(url) {
    url = String(url || '');
    return url.indexOf('/youtubei/') !== -1 ||
      url.indexOf('youtube.com/') !== -1 ||
      url.charAt(0) === '/';
  }

  function cleanPlayerRequest(body) {
    var data = JSON.parse(body);
    delete data.adSignalsInfo;
    if (data.context) delete data.context.adSignalsInfo;
    if (!data.playbackContext) data.playbackContext = {};
    if (!data.playbackContext.contentPlaybackContext) {
      data.playbackContext.contentPlaybackContext = {};
    }
    data.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd = true;
    return JSON.stringify(data);
  }

  try {
    var origStringify = JSON.stringify;
    JSON.stringify = function (value) {
      var text = origStringify.apply(this, arguments);
      try {
        if (typeof text === 'string' &&
            text.indexOf('contentPlaybackContext') !== -1 &&
            text.indexOf('isInlinePlaybackNoAd') === -1) {
          return cleanPlayerRequest(text);
        }
      } catch (e) {}
      return text;
    };
  } catch (e) {}

  // fetch: limpa as respostas da API interna do YouTube (youtubei).
  try {
    var origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function (input, init) {
        var url = '';
        try { url = (typeof input === 'string') ? input : (input && input.url) || ''; } catch (e) {}
        try {
          if (url.indexOf('/youtubei/v1/player') !== -1 && init &&
              typeof init.body === 'string') {
            init = Object.assign({}, init, { body: cleanPlayerRequest(init.body) });
            arguments[1] = init;
          }
        } catch (e) {}
        var promise = origFetch.apply(this, arguments);
        if (!isYouTubeRequest(url)) return promise;
        return promise.then(function (response) {
          try {
            var type = response.headers.get('content-type') || '';
            if (type.indexOf('json') === -1) return response;
            return response.clone().text().then(function (text) {
              if (!looksLikeAdData(text)) return response;
              var data = prune(JSON.parse(text), 0);
              var headers = new Headers(response.headers);
              headers.delete('content-length');
              headers.delete('content-encoding');
              return new Response(JSON.stringify(data), {
                status: response.status,
                statusText: response.statusText,
                headers: headers
              });
            }).catch(function () { return response; });
          } catch (e) { return response; }
        });
      };
    }
  } catch (e) {}

  // XMLHttpRequest: intercepta a leitura da resposta. Isto pega também
  // pedidos com responseType "json", em que o navegador entrega o objeto
  // já convertido e o JSON.parse nunca é chamado — era por aí que o
  // anúncio do primeiro vídeo escapava.
  try {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    var respDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response');
    var respTextDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__vlUrl = url || '';
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      var xhr = this;
      try {
        if (isYouTubeRequest(xhr.__vlUrl) && respDesc && respDesc.get) {
          var cleanedText = null;
          var cleanedObj = null;
          var computed = false;
          var compute = function () {
            if (computed || xhr.readyState !== 4) return;
            computed = true;
            try {
              if (xhr.responseType === 'json') {
                var obj = respDesc.get.call(xhr);
                if (obj && typeof obj === 'object') cleanedObj = prune(obj, 0);
              } else if (xhr.responseType === 'arraybuffer') {
                var buf = respDesc.get.call(xhr);
                if (buf && buf.byteLength) {
                  var decoded = new TextDecoder('utf-8').decode(buf);
                  if (looksLikeAdData(decoded)) {
                    cleanedObj = prune(JSON.parse(decoded), 0);
                    cleanedText = JSON.stringify(cleanedObj);
                    cleanedObj = new TextEncoder().encode(cleanedText).buffer;
                  }
                }
              } else if (!xhr.responseType || xhr.responseType === 'text') {
                var text = respTextDesc.get.call(xhr);
                if (looksLikeAdData(text)) {
                  cleanedObj = prune(JSON.parse(text), 0);
                  cleanedText = JSON.stringify(cleanedObj);
                }
              }
            } catch (e) {}
          };
          Object.defineProperty(xhr, 'response', {
            configurable: true,
            get: function () {
              compute();
              return cleanedObj !== null ? cleanedObj : respDesc.get.call(xhr);
            }
          });
          Object.defineProperty(xhr, 'responseText', {
            configurable: true,
            get: function () {
              compute();
              return cleanedText !== null ? cleanedText : respTextDesc.get.call(xhr);
            }
          });
        }
      } catch (e) {}
      try {
        if (String(xhr.__vlUrl || '').indexOf('/youtubei/v1/player') !== -1 &&
            typeof arguments[0] === 'string') {
          arguments[0] = cleanPlayerRequest(arguments[0]);
        }
      } catch (e) {}
      return origSend.apply(this, arguments);
    };
  } catch (e) {}

  // Response.json()/text(): última rede de segurança para qualquer fetch
  // que tenha escapado do gancho acima.
  try {
    if (window.Response && Response.prototype.json) {
      var origJson = Response.prototype.json;
      Response.prototype.json = function () {
        return origJson.apply(this, arguments).then(function (data) {
          try { if (data && typeof data === 'object') prune(data, 0); } catch (e) {}
          return data;
        });
      };
    }
  } catch (e) {}

  // Limpa os dados iniciais no instante em que o YouTube os define,
  // antes de o player conseguir ler os anúncios deles.
  ['ytInitialPlayerResponse', 'ytInitialData'].forEach(function (name) {
    var value = window[name];
    if (value) prune(value, 0);
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: true,
        get: function () { return value; },
        set: function (v) { value = prune(v, 0); }
      });
    } catch (e) {}
  });

  // Dados iniciais da primeira página (objetos globais).
  var globalTries = 0;
  var globalTimer = setInterval(function () {
    globalTries++;
    try {
      if (window.ytInitialPlayerResponse) prune(window.ytInitialPlayerResponse, 0);
      if (window.ytInitialData) prune(window.ytInitialData, 0);
    } catch (e) {}
    if (globalTries > 40) clearInterval(globalTimer);
  }, 400);

  // ---- Pular anúncio que escapar + estado de reprodução -----------------
  var wasMuted = null;
  var lastMainTime = 0;
  var vlReloaded = {};
  var vlPageReloaded = {};
  function isVisible(el) {
    if (!el) return false;
    try {
      var style = window.getComputedStyle(el);
      var rect = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' &&
        rect.width > 0 && rect.height > 0;
    } catch (e) { return false; }
  }
  var adSince = 0;
  function reportPlaying(video) {
    try {
      if (window.webkit && window.webkit.messageHandlers &&
          window.webkit.messageHandlers.videoLivre) {
        window.webkit.messageHandlers.videoLivre.postMessage({
          playing: !!video && !video.paused && !video.ended
        });
      }
    } catch (e) {}
  }

  function hookVideo(video) {
    if (!video || video.__vlHooked) return;
    video.__vlHooked = true;
    ['play', 'playing', 'pause', 'ended'].forEach(function (ev) {
      video.addEventListener(ev, function () { reportPlaying(video); });
    });
  }

  setInterval(function () {
    applyCssAndDark();
    try {
      var video = document.querySelector('video');
      hookVideo(video);
      // Si el player ya tiene su respuesta cargada, renombrar/borrar los
      // campos de anuncio en vivo puede cancelar el del final.
      try {
        var liveApi = document.getElementById('movie_player');
        if (liveApi && liveApi.getPlayerResponse) {
          var liveResp = liveApi.getPlayerResponse();
          if (liveResp && (liveResp.adPlacements || liveResp.playerAds ||
              liveResp.adSlots)) {
            prune(liveResp, 0);
          }
        }
      } catch (e) {}
      var player = document.querySelector('.html5-video-player');
      var adOverlay = document.querySelector(
        '.ytp-ad-player-overlay, .ytp-ad-player-overlay-instream-info, ' +
        '.ytp-ad-module, .ytp-ad-text, .ytp-ad-preview-container');
      var ssapAd = false;
      try {
        var statsApi = document.getElementById('movie_player');
        if (statsApi && statsApi.getStatsForNerds) {
          var stats = statsApi.getStatsForNerds();
          ssapAd = !!(stats && stats.debug_info &&
            stats.debug_info.indexOf('SSAP, AD') === 0);
        }
      } catch (e) {}
      var adShowing = (player && (player.classList.contains('ad-showing') ||
          player.classList.contains('ad-interrupting'))) ||
        isVisible(adOverlay) || ssapAd;
      if (!adShowing && video && isFinite(video.currentTime) && video.currentTime > 0) {
        lastMainTime = video.currentTime;
      }
      if (adShowing && !adSince) adSince = Date.now();
      if (!adShowing) adSince = 0;
      // Segunda etapa: anúncio ainda na tela depois da recarga do player,
      // recarrega a página do vídeo uma vez (guardas em memória, por abertura).
      if (adShowing && adSince && Date.now() - adSince > 8000) {
        try {
          var vid2 = new URLSearchParams(location.search).get('v');
          var lastPageReload = 0;
          try {
            lastPageReload = parseInt(
              sessionStorage.getItem('vl-page-reload-' + vid2) || '0', 10);
          } catch (e) {}
          if (vid2 && !vlPageReloaded[vid2] &&
              Date.now() - lastPageReload > 5 * 60 * 1000) {
            vlPageReloaded[vid2] = true;
            try {
              sessionStorage.setItem('vl-page-reload-' + vid2,
                String(Date.now()));
            } catch (e) {}
            var start2 = lastMainTime > 5 ? Math.floor(lastMainTime) : 0;
            location.replace('https://m.youtube.com/watch?v=' + vid2 +
              '&t=' + start2 + 's&autoplay=1');
            return;
          }
        } catch (e) {}
      }
      if (adShowing && video) {
        // Rede de segurança: se um anúncio escapar (acontecia no primeiro
        // vídeo ao abrir o app), recarrega o mesmo vídeo uma única vez já
        // com o bloqueador quente, em vez de deixar o anúncio tocar.
        try {
          var api0 = document.getElementById('movie_player');
          var vid = null;
          try { vid = new URLSearchParams(location.search).get('v'); } catch (e) {}
          if (!vid && api0 && api0.getVideoData) vid = api0.getVideoData().video_id;
          var reloadInfo = vlReloaded[vid] || { count: 0, at: 0 };
          if (vid && api0 && api0.loadVideoById && reloadInfo.count < 3 &&
              Date.now() - reloadInfo.at > 15000) {
            reloadInfo.count++;
            reloadInfo.at = Date.now();
            vlReloaded[vid] = reloadInfo;
            var startAt = lastMainTime > 5 ? Math.floor(lastMainTime) : 0;
            if (api0.stopVideo) api0.stopVideo();
            api0.loadVideoById(vid, startAt);
            return;
          }
        } catch (e) {}
        if (wasMuted === null) wasMuted = video.muted;
        video.muted = true;
        try { video.playbackRate = 16; } catch (e) {}
        // Pede ao próprio player para pular, se ele aceitar.
        try {
          var api = document.getElementById('movie_player');
          if (api && api.skipAd) api.skipAd();
        } catch (e) {}
        var skip = document.querySelector(
          '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, ' +
          '.ytp-skip-ad-button__text, button[class*="skip" i]'
        );
        if (skip) skip.click();
        // Botão de pular pelo texto (português/espanhol/inglês), sem clicar
        // no aviso de contagem ("pular em 5s" tem número, é excluído).
        var buttons = document.querySelectorAll('button');
        for (var b = 0; b < buttons.length; b++) {
          var label = (buttons[b].textContent || '').trim().toLowerCase();
          if (/^(pular|saltar|skip|omitir)/.test(label) && !/\d/.test(label)) {
            buttons[b].click();
            break;
          }
        }
        if (isFinite(video.duration) && video.duration > 0) {
          try { video.currentTime = video.duration; } catch (e) {}
        }
      } else if (video && wasMuted !== null) {
        video.muted = wasMuted;
        wasMuted = null;
        try { if (video.playbackRate > 2) video.playbackRate = 1; } catch (e) {}
      }
      // Remove itens promovidos que o CSS não pegou.
      var promoted = document.querySelectorAll(
        'ytm-promoted-video-renderer, ytm-ad-slot-renderer, ytd-promoted-video-renderer, ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer'
      );
      for (var i = 0; i < promoted.length; i++) {
        if (promoted[i].parentNode) promoted[i].parentNode.removeChild(promoted[i]);
      }
    } catch (e) {}
  }, 300);
})();
