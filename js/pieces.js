(function (global) {
  'use strict';

  var ShaeChess = global.ShaeChess = global.ShaeChess || {};

  var PIECE_NAMES = {
    '1': 'White Pawn',
    '2': 'White Knight',
    '3': 'White Bishop',
    '4': 'White Rook',
    '5': 'White Queen',
    '6': 'White King',
    '-1': 'Black Pawn',
    '-2': 'Black Knight',
    '-3': 'Black Bishop',
    '-4': 'Black Rook',
    '-5': 'Black Queen',
    '-6': 'Black King'
  };

  var svgCache = {};
  var uriCache = {};

  function buildDefs(isWhite) {
    if (isWhite) {
      return (
        '<defs>' +
          '<linearGradient id="g" x1="0.15" y1="0.05" x2="0.88" y2="0.95">' +
            '<stop offset="0%" stop-color="#fffaf0"/>' +
            '<stop offset="52%" stop-color="#eedec0"/>' +
            '<stop offset="100%" stop-color="#c3a472"/>' +
          '</linearGradient>' +
          '<linearGradient id="sh" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.72"/>' +
            '<stop offset="55%" stop-color="#ffffff" stop-opacity="0.0"/>' +
          '</linearGradient>' +
        '</defs>'
      );
    }
    return (
      '<defs>' +
        '<linearGradient id="g" x1="0.15" y1="0.05" x2="0.9" y2="0.95">' +
          '<stop offset="0%" stop-color="#56504b"/>' +
          '<stop offset="48%" stop-color="#2c2825"/>' +
          '<stop offset="100%" stop-color="#12100f"/>' +
        '</linearGradient>' +
        '<linearGradient id="sh" x1="0" y1="0" x2="1" y2="0">' +
          '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>' +
          '<stop offset="55%" stop-color="#ffffff" stop-opacity="0.0"/>' +
        '</linearGradient>' +
      '</defs>'
    );
  }

  function styleTokens(isWhite) {
    if (isWhite) {
      return {
        stroke: '#261d16',
        accent: '#7d623d',
        eye: '#261d16',
        ring: '#d7bc8e'
      };
    }
    return {
      stroke: '#0d0b0a',
      accent: '#cbc1b4',
      eye: '#e8dfd1',
      ring: '#9b9185'
    };
  }

  function wrapSvg(isWhite, body) {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">' +
        buildDefs(isWhite) +
        '<g stroke-linecap="round" stroke-linejoin="round">' +
          body +
        '</g>' +
      '</svg>'
    );
  }

  function buildPawn(isWhite) {
    var t = styleTokens(isWhite);
    return wrapSvg(isWhite,
      '<ellipse cx="32" cy="56.5" rx="16.5" ry="3.2" fill="rgba(0,0,0,0.22)" stroke="none"/>' +
      '<path d="M17 55 C17 50.5 21 48 25 46.8 C27.2 41.5 28.4 35.5 28 29.8 C24.6 28.6 22.8 25.8 25.5 23.6 C22.5 21.4 22.4 16.5 25.8 13.8 C29.4 11 34.6 11 38.2 13.8 C41.6 16.5 41.5 21.4 38.5 23.6 C41.2 25.8 39.4 28.6 36 29.8 C35.6 35.5 36.8 41.5 39 46.8 C43 48 47 50.5 47 55 Z" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.3"/>' +
      '<path d="M25.2 25.8 Q32 27.6 38.8 25.8" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M22.5 47.4 Q32 49.4 41.5 47.4" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M19 52.3 L45 52.3" fill="none" stroke="' + t.accent + '" stroke-width="1.4"/>' +
      '<circle cx="29.5" cy="17.2" r="2.6" fill="url(#sh)" stroke="none"/>'
    );
  }

  function buildRook(isWhite) {
    var t = styleTokens(isWhite);
    return wrapSvg(isWhite,
      '<ellipse cx="32" cy="56.5" rx="18.5" ry="3.3" fill="rgba(0,0,0,0.22)" stroke="none"/>' +
      '<path d="M18 14 L23 14 L23 18.5 L28.5 18.5 L28.5 14 L35.5 14 L35.5 18.5 L41 18.5 L41 14 L46 14 L46 24.5 L42.2 27.6 L42.2 44.8 L47 49 L47 55 L17 55 L17 49 L21.8 44.8 L21.8 27.6 L18 24.5 Z" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.3"/>' +
      '<path d="M19.5 24.5 L44.5 24.5" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M22.5 27.8 L41.5 27.8" fill="none" stroke="' + t.accent + '" stroke-width="1.4"/>' +
      '<path d="M22.2 44.8 L41.8 44.8" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M19 49.4 L45 49.4" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M19 52.5 L45 52.5" fill="none" stroke="' + t.accent + '" stroke-width="1.3"/>' +
      '<rect x="23" y="28.5" width="5.5" height="15" rx="1" fill="url(#sh)" stroke="none"/>'
    );
  }

  function buildKnight(isWhite) {
    var t = styleTokens(isWhite);
    return wrapSvg(isWhite,
      '<ellipse cx="32" cy="56.5" rx="18.5" ry="3.3" fill="rgba(0,0,0,0.22)" stroke="none"/>' +
      '<path d="M17 55 L17 49.5 C19.5 47.4 22.5 46.2 24.5 45.2 C25.2 39.2 28.5 34.4 33 30.8 C30.4 30.2 27.4 31.8 24.5 34.2 C22.5 35.8 19.6 35.9 17.5 34.2 C15.2 32.3 15.1 28.6 17.8 25.8 C20.4 23 23.2 20.6 25.4 17.4 L26.2 11.4 L31.2 14.5 C32.8 12.2 35.2 10.6 37.8 10.4 L38.5 14.8 C44.5 17.8 48.2 25 48.2 34 C48.2 39.8 46.2 44.2 43.2 46.6 C45.4 47.6 47 49 47 51.2 L47 55 Z" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.3"/>' +
      '<path d="M38.2 17.4 C43 21.4 44.6 28.2 43.5 36.8 C42.8 40.5 41.2 43.2 39.5 45" fill="none" stroke="' + t.accent + '" stroke-width="1.6"/>' +
      '<path d="M19.5 49.5 L44.5 49.5" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M19 52.6 L45 52.6" fill="none" stroke="' + t.accent + '" stroke-width="1.3"/>' +
      '<circle cx="26.5" cy="21.8" r="1.7" fill="' + t.eye + '" stroke="none"/>' +
      '<path d="M19.4 29.8 C20.4 29.2 21.2 29.7 21.2 30.8" fill="none" stroke="' + t.eye + '" stroke-width="1.4"/>' +
      '<path d="M27.5 16.8 C31.5 15.5 36.2 18 39 24.5" fill="none" stroke="url(#sh)" stroke-width="3.2"/>'
    );
  }

  function buildBishop(isWhite) {
    var t = styleTokens(isWhite);
    return wrapSvg(isWhite,
      '<ellipse cx="32" cy="56.5" rx="18" ry="3.3" fill="rgba(0,0,0,0.22)" stroke="none"/>' +
      '<circle cx="32" cy="11.2" r="3.1" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.1"/>' +
      '<path d="M17.5 55 C17.5 50.6 20.8 48.2 24.5 46.8 C25.2 42.4 25.8 39.2 25.5 36.2 C21.8 33.8 20.4 29 21.6 24.2 C22.8 19.2 27.4 15.2 32 14.3 C36.6 15.2 41.2 19.2 42.4 24.2 C43.6 29 42.2 33.8 38.5 36.2 C38.2 39.2 38.8 42.4 39.5 46.8 C43.2 48.2 46.5 50.6 46.5 55 Z" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.3"/>' +
      '<path d="M27.6 20.8 L35.8 29" fill="none" stroke="' + t.accent + '" stroke-width="2.1"/>' +
      '<path d="M29 26.5 L35 26.5 M32 23.5 L32 29.5" fill="none" stroke="' + t.accent + '" stroke-width="1.6"/>' +
      '<path d="M24.2 36.4 Q32 38.2 39.8 36.4" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M22.5 47.4 Q32 49.4 41.5 47.4" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M19.5 52.3 L44.5 52.3" fill="none" stroke="' + t.accent + '" stroke-width="1.3"/>' +
      '<ellipse cx="26.8" cy="24.5" rx="2.4" ry="5.5" transform="rotate(-14 26.8 24.5)" fill="url(#sh)" stroke="none"/>'
    );
  }

  function buildQueen(isWhite) {
    var t = styleTokens(isWhite);
    return wrapSvg(isWhite,
      '<ellipse cx="32" cy="56.5" rx="19" ry="3.4" fill="rgba(0,0,0,0.22)" stroke="none"/>' +
      '<circle cx="13.5" cy="17.5" r="2.3" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="1.8"/>' +
      '<circle cx="21.8" cy="12.5" r="2.4" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="1.8"/>' +
      '<circle cx="32" cy="10.4" r="2.6" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="1.8"/>' +
      '<circle cx="42.2" cy="12.5" r="2.4" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="1.8"/>' +
      '<circle cx="50.5" cy="17.5" r="2.3" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="1.8"/>' +
      '<path d="M14.5 20.2 L20.5 36.2 L22.2 15.2 L28.2 35.2 L32 13.2 L35.8 35.2 L41.8 15.2 L43.5 36.2 L49.5 20.2 L44.2 42.2 L42.8 46.5 C46 48 48 50.4 48 55 L16 55 C16 50.4 18 48 21.2 46.5 L19.8 42.2 Z" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.2"/>' +
      '<path d="M20.2 42 Q32 44.2 43.8 42" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M21.4 46.8 Q32 49 42.6 46.8" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M18.2 52.1 L45.8 52.1" fill="none" stroke="' + t.accent + '" stroke-width="1.4"/>' +
      '<circle cx="32" cy="39.5" r="1.5" fill="' + t.ring + '" stroke="' + t.stroke + '" stroke-width="1"/>'
    );
  }

  function buildKing(isWhite) {
    var t = styleTokens(isWhite);
    return wrapSvg(isWhite,
      '<ellipse cx="32" cy="56.5" rx="19" ry="3.4" fill="rgba(0,0,0,0.22)" stroke="none"/>' +
      '<path d="M32 7.5 L32 16.5 M27.5 11.5 L36.5 11.5" fill="none" stroke="' + t.stroke + '" stroke-width="3.2"/>' +
      '<path d="M32 8.2 L32 15.8 M28.2 11.5 L35.8 11.5" fill="none" stroke="' + t.ring + '" stroke-width="1.5"/>' +
      '<path d="M22.5 22.8 C22.5 17.5 27.6 15.6 32 18.8 C36.4 15.6 41.5 17.5 41.5 22.8 C46.8 22.5 50.6 26.8 49.4 32.8 C48.4 37.5 44.8 40.5 43.2 42.6 L42.5 46.8 C46 48.2 48 50.6 48 55 L16 55 C16 50.6 18 48.2 21.5 46.8 L20.8 42.6 C19.2 40.5 15.6 37.5 14.6 32.8 C13.4 26.8 17.2 22.5 22.5 22.8 Z" fill="url(#g)" stroke="' + t.stroke + '" stroke-width="2.3"/>' +
      '<path d="M32 19.2 L32 39.5 M24.2 23.2 C25.8 28.5 26.5 34 26.8 39.5 M39.8 23.2 C38.2 28.5 37.5 34 37.2 39.5" fill="none" stroke="' + t.accent + '" stroke-width="1.4"/>' +
      '<path d="M20.8 42.4 Q32 44.5 43.2 42.4" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M21.5 46.9 Q32 49.1 42.5 46.9" fill="none" stroke="' + t.accent + '" stroke-width="1.5"/>' +
      '<path d="M18.2 52.1 L45.8 52.1" fill="none" stroke="' + t.accent + '" stroke-width="1.4"/>' +
      '<ellipse cx="21.5" cy="30.5" rx="2.6" ry="5.5" transform="rotate(-18 21.5 30.5)" fill="url(#sh)" stroke="none"/>'
    );
  }

  function buildSvg(code) {
    var abs = Math.abs(code);
    var isWhite = code > 0;
    if (abs === 1) return buildPawn(isWhite);
    if (abs === 2) return buildKnight(isWhite);
    if (abs === 3) return buildBishop(isWhite);
    if (abs === 4) return buildRook(isWhite);
    if (abs === 5) return buildQueen(isWhite);
    if (abs === 6) return buildKing(isWhite);
    return '';
  }

  function getSvg(code) {
    var key = String(code);
    if (!svgCache[key]) {
      svgCache[key] = buildSvg(code);
    }
    return svgCache[key];
  }

  function getDataUri(code) {
    var key = String(code);
    if (!uriCache[key]) {
      var svg = getSvg(code);
      if (!svg) return '';
      uriCache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    return uriCache[key];
  }

  function getSymbolName(code) {
    return PIECE_NAMES[String(code)] || '';
  }

  function createElement(code, className) {
    var img = document.createElement('img');
    img.src = getDataUri(code);
    img.alt = getSymbolName(code);
    img.className = className || 'piece-sprite';
    img.setAttribute('draggable', 'false');
    return img;
  }

  function preload() {
    var codes = [1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6];
    var i;
    for (i = 0; i < codes.length; i++) {
      getDataUri(codes[i]);
    }
  }

  ShaeChess.Pieces = {
    getSvg: getSvg,
    getDataUri: getDataUri,
    getSymbolName: getSymbolName,
    createElement: createElement,
    preload: preload
  };
})(window);
