(function (global) {
  'use strict';

  var ShaeChess = global.ShaeChess = global.ShaeChess || {};

  var STORAGE_KEY = 'shae_chess_state_v1';
  var TIME_CONTROLS = {
    '0+0': { baseMs: 0, incMs: 0, label: 'Untimed' },
    '1+1': { baseMs: 60000, incMs: 1000, label: '1+1' },
    '3+2': { baseMs: 180000, incMs: 2000, label: '3+2' },
    '5+0': { baseMs: 300000, incMs: 0, label: '5+0' },
    '10+0': { baseMs: 600000, incMs: 0, label: '10+0' }
  };

  var PIECE_VALUES = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 0 };
  var DIFF_LABELS = {
    beginner: 'Beginner',
    casual: 'Casual',
    club: 'Club',
    master: 'Master'
  };

  var supportsPassive = false;
  try {
    var passiveOpts = Object.defineProperty({}, 'passive', {
      get: function () {
        supportsPassive = true;
        return true;
      }
    });
    global.addEventListener('testPassive', null, passiveOpts);
    global.removeEventListener('testPassive', null, passiveOpts);
  } catch (e) {}

  var PASSIVE_FALSE = supportsPassive ? { passive: false } : false;

  // Application State
  var game = null;
  var settings = {
    mode: 'ai',          // 'ai' | 'pass'
    sidePref: 'white',   // 'white' | 'random' | 'black'
    difficulty: 'casual',
    timeControl: '0+0',
    theme: 'walnut',     // 'walnut' | 'obsidian' | 'emerald'
    autoFlip: true
  };
  var draftSettings = null;
  var humanColor = 1;    // 1 (White) or -1 (Black) when mode === 'ai'
  var flipped = false;
  var selectedSq = null;
  var legalMovesForSelected = [];
  var hintMove = null;
  var reviewPly = null;  // null = live; number 0..history.length = reviewing
  var promoPending = null;
  var gameOverOverride = null;

  // Clock State
  var clocks = {
    whiteMs: 0,
    blackMs: 0,
    incMs: 0,
    lastTickAt: 0,
    enabled: false
  };
  var clockIntervalId = null;

  // Layout / Board Geometry
  var sqSize = 40;
  var boardSize = 320;
  var dpr = global.devicePixelRatio || 1;
  var squareEls = [];
  var pieceNodes = []; // length 64: { el: HTMLElement, code: number } | null
  var dragState = null;

  // AI Worker & Requests
  var aiWorker = null;
  var workerFailed = false;
  var aiThinking = false;
  var aiReqCounter = 0;
  var activeAiReqId = 0;
  var activeAiPurpose = null; // 'move' | 'hint'

  // Particle System
  var particles = [];
  var particleRafId = 0;
  var particleCtx = null;

  // Service Worker status
  var swStatusText = 'Checking...';
  var copyToastTimer = null;

  // DOM Cache
  var dom = {};

  function byId(id) {
    return document.getElementById(id);
  }

  function setClass(el, cls, active) {
    if (!el) return;
    if (active) el.classList.add(cls);
    else el.classList.remove(cls);
  }

  function cloneSettings(src) {
    return {
      mode: src.mode,
      sidePref: src.sidePref,
      difficulty: src.difficulty,
      timeControl: src.timeControl,
      theme: src.theme,
      autoFlip: !!src.autoFlip
    };
  }

  function cacheDom() {
    dom.topbar = byId('topbar');
    dom.offlinePill = byId('offline-pill');
    dom.offlinePillText = byId('offline-pill-text');
    dom.btnSound = byId('btn-sound');
    dom.iconSoundOn = byId('icon-sound-on');
    dom.iconSoundOff = byId('icon-sound-off');
    dom.btnSettings = byId('btn-settings');
    dom.btnInfo = byId('btn-info');

    dom.oppBar = byId('opponent-bar');
    dom.oppBadge = byId('opp-badge');
    dom.oppName = byId('opp-name');
    dom.aiThinking = byId('ai-thinking');
    dom.oppCaptures = byId('opp-captures');
    dom.oppMaterial = byId('opp-material');
    dom.oppClock = byId('opp-clock');

    dom.plyBar = byId('player-bar');
    dom.plyBadge = byId('ply-badge');
    dom.plyName = byId('ply-name');
    dom.plyCaptures = byId('ply-captures');
    dom.plyMaterial = byId('ply-material');
    dom.plyClock = byId('ply-clock');

    dom.boardStage = byId('board-stage');
    dom.boardFrame = byId('board-frame');
    dom.boardContainer = byId('board-container');
    dom.boardSquares = byId('board-squares');
    dom.boardPieces = byId('board-pieces');
    dom.boardParticles = byId('board-particles');
    dom.reviewBanner = byId('review-banner');
    dom.reviewBannerText = byId('review-banner-text');
    dom.btnReviewLive = byId('btn-review-live');

    dom.actionbar = byId('actionbar');
    dom.btnNew = byId('btn-new');
    dom.btnUndo = byId('btn-undo');
    dom.btnHint = byId('btn-hint');
    dom.btnFlip = byId('btn-flip');
    dom.btnMoves = byId('btn-moves');
    dom.movesCount = byId('moves-count');

    dom.modalBackdrop = byId('modal-backdrop');
    dom.modalPromotion = byId('modal-promotion');
    dom.promoChoices = byId('promo-choices');
    dom.modalSettings = byId('modal-settings');
    dom.modalMoves = byId('modal-moves');
    dom.modalGameOver = byId('modal-gameover');
    dom.modalInfo = byId('modal-info');

    dom.optMode = byId('opt-mode');
    dom.optSide = byId('opt-side');
    dom.optDiff = byId('opt-diff');
    dom.optTime = byId('opt-time');
    dom.optTheme = byId('opt-theme');
    dom.groupSide = byId('group-side');
    dom.groupDiff = byId('group-diff');
    dom.chkSound = byId('chk-sound');
    dom.chkAutoflip = byId('chk-autoflip');

    dom.btnSettingsClose = byId('btn-settings-close');
    dom.btnResumeGame = byId('btn-resume-game');
    dom.btnStartGame = byId('btn-start-game');

    dom.btnMovesClose = byId('btn-moves-close');
    dom.btnScrubStart = byId('btn-scrub-start');
    dom.btnScrubPrev = byId('btn-scrub-prev');
    dom.btnScrubNext = byId('btn-scrub-next');
    dom.btnScrubLive = byId('btn-scrub-live');
    dom.scrubLabel = byId('scrub-label');
    dom.movesList = byId('moves-list');
    dom.copyToast = byId('copy-toast');
    dom.btnCopyFen = byId('btn-copy-fen');
    dom.btnCopyPgn = byId('btn-copy-pgn');

    dom.goBadge = byId('go-badge');
    dom.goTitle = byId('go-title');
    dom.goReason = byId('go-reason');
    dom.goMeta = byId('go-meta');
    dom.btnGoRematch = byId('btn-go-rematch');
    dom.btnGoSwap = byId('btn-go-swap');
    dom.btnGoReview = byId('btn-go-review');

    dom.btnInfoClose = byId('btn-info-close');
    dom.btnInfoDone = byId('btn-info-done');
    dom.infoNetStatus = byId('info-net-status');
    dom.infoSwStatus = byId('info-sw-status');
  }

  // Theme & Sound UI
  function applyTheme(themeName) {
    var body = document.body;
    body.className = body.className.replace(/\btheme-[a-z]+\b/g, '').replace(/\s+/g, ' ').trim();
    body.className = (body.className ? body.className + ' ' : '') + 'theme-' + (themeName || 'walnut');
  }

  function updateSoundIcons() {
    var muted = ShaeChess.Audio.isMuted();
    if (muted) {
      dom.iconSoundOn.classList.add('is-hidden');
      dom.iconSoundOff.classList.remove('is-hidden');
    } else {
      dom.iconSoundOn.classList.remove('is-hidden');
      dom.iconSoundOff.classList.add('is-hidden');
    }
    if (dom.chkSound) {
      dom.chkSound.checked = !muted;
    }
  }

  // Board Grid Creation & Coordinate Helpers
  function sqToVisRowCol(sq) {
    var row = sq >> 3;
    var col = sq & 7;
    if (flipped) {
      return { visRow: 7 - row, visCol: 7 - col };
    }
    return { visRow: row, visCol: col };
  }

  function visRowColToSq(visRow, visCol) {
    var row = flipped ? (7 - visRow) : visRow;
    var col = flipped ? (7 - visCol) : visCol;
    return (row << 3) | col;
  }

  function buildBoardSquares() {
    var i;
    dom.boardSquares.innerHTML = '';
    squareEls = [];
    for (i = 0; i < 64; i++) {
      var sqEl = document.createElement('div');
      sqEl.className = 'board-sq';
      dom.boardSquares.appendChild(sqEl);
      squareEls.push(sqEl);
    }
    for (i = 0; i < 64; i++) {
      pieceNodes[i] = null;
    }
  }

  function layoutBoard() {
    var vw = global.innerWidth || document.documentElement.clientWidth || 320;
    var vh = global.innerHeight || document.documentElement.clientHeight || 460;

    if (vh <= 495 || vw <= 340) {
      document.body.classList.add('compact-layout');
    } else {
      document.body.classList.remove('compact-layout');
    }

    var topH = dom.topbar ? dom.topbar.offsetHeight : 38;
    var oppH = dom.oppBar ? dom.oppBar.offsetHeight : 34;
    var plyH = dom.plyBar ? dom.plyBar.offsetHeight : 34;
    var actH = dom.actionbar ? dom.actionbar.offsetHeight : 44;
    var framePad = document.body.classList.contains('compact-layout') ? 8 : 10;

    var availW = vw - 14 - framePad;
    var availH = vh - topH - oppH - plyH - actH - framePad - 8;
    var rawSize = Math.max(192, Math.min(availW, availH, 560));

    sqSize = Math.floor(rawSize / 8);
    boardSize = sqSize * 8;

    dom.boardContainer.style.width = boardSize + 'px';
    dom.boardContainer.style.height = boardSize + 'px';

    var barWidth = (boardSize + framePad) + 'px';
    dom.oppBar.style.maxWidth = barWidth;
    dom.plyBar.style.maxWidth = barWidth;

    dpr = global.devicePixelRatio || 1;
    dom.boardParticles.width = Math.floor(boardSize * dpr);
    dom.boardParticles.height = Math.floor(boardSize * dpr);
    dom.boardParticles.style.width = boardSize + 'px';
    dom.boardParticles.style.height = boardSize + 'px';
    particleCtx = dom.boardParticles.getContext('2d');
    if (particleCtx) {
      particleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    var i;
    for (i = 0; i < 64; i++) {
      squareEls[i].style.width = sqSize + 'px';
      squareEls[i].style.height = sqSize + 'px';
      if (pieceNodes[i]) {
        pieceNodes[i].el.style.width = sqSize + 'px';
        pieceNodes[i].el.style.height = sqSize + 'px';
        setNodeTransform(pieceNodes[i].el, i, true);
      }
    }
  }

  function setNodeTransform(el, sq, instant) {
    var pos = sqToVisRowCol(sq);
    var x = pos.visCol * sqSize;
    var y = pos.visRow * sqSize;
    if (instant) {
      el.classList.add('no-anim');
    } else {
      el.classList.remove('no-anim');
    }
    var tr = 'translate3d(' + x + 'px, ' + y + 'px, 0)';
    el.style.webkitTransform = tr;
    el.style.transform = tr;
    if (instant) {
      // Force style flush so subsequent transitions work cleanly
      void el.offsetWidth;
      el.classList.remove('no-anim');
    }
  }

  function setNodePixelPos(el, x, y) {
    var tr = 'translate3d(' + Math.round(x) + 'px, ' + Math.round(y) + 'px, 0)';
    el.style.webkitTransform = tr;
    el.style.transform = tr;
  }

  function createPieceNode(sq, code) {
    var wrap = document.createElement('div');
    wrap.className = 'piece-node';
    wrap.style.width = sqSize + 'px';
    wrap.style.height = sqSize + 'px';
    var img = ShaeChess.Pieces.createElement(code, 'piece-sprite');
    wrap.appendChild(img);
    setNodeTransform(wrap, sq, true);
    dom.boardPieces.appendChild(wrap);
    return { el: wrap, code: code };
  }

  function removePieceNodeAt(sq) {
    if (pieceNodes[sq]) {
      if (pieceNodes[sq].el.parentNode) {
        pieceNodes[sq].el.parentNode.removeChild(pieceNodes[sq].el);
      }
      pieceNodes[sq] = null;
    }
  }

  // Board Rendering & Display Position
  function isReviewing() {
    var histLen = game ? game.getHistory().length : 0;
    return reviewPly !== null && reviewPly < histLen;
  }

  function getDisplayedGame() {
    if (!isReviewing()) return game;
    var hist = game.getHistory();
    if (reviewPly === 0) {
      return new ShaeChess.Engine();
    }
    var entry = hist[reviewPly - 1];
    if (entry && entry.fenAfter) {
      return new ShaeChess.Engine(entry.fenAfter);
    }
    var temp = new ShaeChess.Engine();
    var i;
    for (i = 0; i < reviewPly; i++) {
      temp.makeMove({ from: hist[i].from, to: hist[i].to, promo: hist[i].promo || 0 });
    }
    return temp;
  }

  function getDisplayedLastMove() {
    var hist = game.getHistory();
    if (isReviewing()) {
      return reviewPly > 0 ? hist[reviewPly - 1] : null;
    }
    return hist.length > 0 ? hist[hist.length - 1] : null;
  }

  function syncPiecesFull(engineInst) {
    var sq;
    dom.boardPieces.innerHTML = '';
    for (sq = 0; sq < 64; sq++) {
      var code = engineInst.getPiece(sq);
      if (code !== 0) {
        pieceNodes[sq] = createPieceNode(sq, code);
      } else {
        pieceNodes[sq] = null;
      }
    }
  }

  function animateMoveOnBoard(move, wasEnPassant) {
    var from = move.from;
    var to = move.to;
    var movingNode = pieceNodes[from];
    if (!movingNode) {
      syncPiecesFull(game);
      return;
    }

    // Remove destination captured piece if any
    if (pieceNodes[to]) {
      removePieceNodeAt(to);
    }

    // Remove en passant captured pawn
    if (wasEnPassant) {
      var epSq = ((from >> 3) << 3) | (to & 7);
      if (epSq !== to && pieceNodes[epSq]) {
        removePieceNodeAt(epSq);
      }
    }

    // Move main piece node
    pieceNodes[from] = null;
    pieceNodes[to] = movingNode;
    setNodeTransform(movingNode.el, to, false);

    // Handle promotion sprite swap
    var finalCode = game.getPiece(to);
    if (finalCode !== movingNode.code && finalCode !== 0) {
      movingNode.code = finalCode;
      var oldImg = movingNode.el.firstChild;
      if (oldImg) {
        oldImg.src = ShaeChess.Pieces.getDataUri(finalCode);
        oldImg.alt = ShaeChess.Pieces.getSymbolName(finalCode);
      }
    }

    // Handle castling rook slide
    if (Math.abs(move.piece) === 6 && Math.abs((from & 7) - (to & 7)) === 2) {
      var row = from >> 3;
      var isKingside = (to & 7) > (from & 7);
      var rookFrom = (row << 3) | (isKingside ? 7 : 0);
      var rookTo = (row << 3) | (isKingside ? 5 : 3);
      var rookNode = pieceNodes[rookFrom];
      if (rookNode) {
        pieceNodes[rookFrom] = null;
        pieceNodes[rookTo] = rookNode;
        setNodeTransform(rookNode.el, rookTo, false);
      }
    }
  }

  function renderSquares(dispGame) {
    var status = dispGame.getStatus();
    var lastMove = getDisplayedLastMove();
    var legalMap = {};
    var i;

    if (!isReviewing()) {
      for (i = 0; i < legalMovesForSelected.length; i++) {
        legalMap[legalMovesForSelected[i].to] = legalMovesForSelected[i];
      }
    }

    var files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    var visIndex;
    for (visIndex = 0; visIndex < 64; visIndex++) {
      var visRow = visIndex >> 3;
      var visCol = visIndex & 7;
      var sq = visRowColToSq(visRow, visCol);
      var row = sq >> 3;
      var col = sq & 7;
      var isLight = ((row + col) & 1) === 0;
      var sqEl = squareEls[visIndex];

      var cls = 'board-sq ' + (isLight ? 'sq-light' : 'sq-dark');
      if (lastMove) {
        if (sq === lastMove.from) cls += ' sq-last-from';
        if (sq === lastMove.to) cls += ' sq-last-to';
      }
      if (!isReviewing() && selectedSq === sq) {
        cls += ' sq-selected';
      }
      if (!isReviewing() && hintMove) {
        if (sq === hintMove.from) cls += ' sq-hint-from';
        if (sq === hintMove.to) cls += ' sq-hint-to';
      }
      if (status.inCheck && status.checkSquare === sq) {
        cls += ' sq-check';
      }
      if (dragState && dragState.hoverSq === sq) {
        cls += ' sq-hover';
      }
      sqEl.className = cls;

      // Clear previous markers/coords safely
      sqEl.innerHTML = '';

      if (visCol === 0) {
        var rankEl = document.createElement('span');
        rankEl.className = 'sq-coord sq-coord-rank';
        rankEl.textContent = String(8 - row);
        sqEl.appendChild(rankEl);
      }
      if (visRow === 7) {
        var fileEl = document.createElement('span');
        fileEl.className = 'sq-coord sq-coord-file';
        fileEl.textContent = files[col];
        sqEl.appendChild(fileEl);
      }

      if (legalMap[sq]) {
        var targetPiece = dispGame.getPiece(sq);
        var isEp = Math.abs(legalMap[sq].piece) === 1 && (legalMap[sq].from & 7) !== (sq & 7) && targetPiece === 0;
        var marker = document.createElement('span');
        marker.className = (targetPiece !== 0 || isEp) ? 'legal-capture' : 'legal-dot';
        sqEl.appendChild(marker);
      }
    }
  }

  // Captured Pieces & Material Advantage
  function computeCapturesAndMaterial(dispGame) {
    var capByWhite = [];
    var capByBlack = [];
    var hist = game.getHistory();
    var limit = isReviewing() ? reviewPly : hist.length;
    var i;

    if (limit > 0) {
      for (i = 0; i < limit; i++) {
        var m = hist[i];
        if (m.captured && m.captured !== 0) {
          if (m.piece > 0) {
            capByWhite.push(-Math.abs(m.captured));
          } else {
            capByBlack.push(Math.abs(m.captured));
          }
        }
      }
    } else if (typeof dispGame.getCapturedPieces === 'function') {
      // Fallback for custom FEN start positions
      var raw = dispGame.getCapturedPieces();
      if (raw) {
        var wArr = raw.white || [];
        var bArr = raw.black || [];
        for (i = 0; i < wArr.length; i++) {
          capByWhite.push(wArr[i] < 0 ? wArr[i] : -wArr[i]);
        }
        for (i = 0; i < bArr.length; i++) {
          capByBlack.push(bArr[i] > 0 ? bArr[i] : -bArr[i]);
        }
      }
    }

    // Compute exact current board material difference
    var matWhite = 0;
    var matBlack = 0;
    var sq;
    for (sq = 0; sq < 64; sq++) {
      var p = dispGame.getPiece(sq);
      if (p > 0) matWhite += (PIECE_VALUES[p] || 0);
      else if (p < 0) matBlack += (PIECE_VALUES[-p] || 0);
    }

    function sortCap(arr) {
      arr.sort(function (a, b) {
        return (PIECE_VALUES[Math.abs(b)] || 0) - (PIECE_VALUES[Math.abs(a)] || 0);
      });
    }
    sortCap(capByWhite);
    sortCap(capByBlack);

    return {
      capByWhite: capByWhite,
      capByBlack: capByBlack,
      diff: matWhite - matBlack
    };
  }

  function renderCaptureStrip(el, pieces) {
    el.innerHTML = '';
    var maxShow = pieces.length > 10 ? 10 : pieces.length;
    var i;
    for (i = 0; i < maxShow; i++) {
      var img = ShaeChess.Pieces.createElement(pieces[i], 'cap-icon');
      el.appendChild(img);
    }
  }

  function formatClock(ms) {
    var clamped = Math.max(0, Math.ceil(ms / 1000));
    var mins = Math.floor(clamped / 60);
    var secs = clamped % 60;
    var mStr = mins < 10 ? ('0' + mins) : String(mins);
    var sStr = secs < 10 ? ('0' + secs) : String(secs);
    return mStr + ':' + sStr;
  }

  function renderPlayerBars(dispGame) {
    var topColor = flipped ? 1 : -1;
    var bottomColor = flipped ? -1 : 1;
    var turn = dispGame.turn();
    var status = getEffectiveStatus(dispGame);
    var mat = computeCapturesAndMaterial(dispGame);

    function labelForColor(c) {
      if (settings.mode === 'pass') {
        return c === 1 ? 'White' : 'Black';
      }
      if (c === humanColor) return 'You';
      return 'AI \u00b7 ' + (DIFF_LABELS[settings.difficulty] || 'Casual');
    }

    dom.oppBadge.className = 'side-badge ' + (topColor === 1 ? 'side-white' : 'side-black');
    dom.plyBadge.className = 'side-badge ' + (bottomColor === 1 ? 'side-white' : 'side-black');
    dom.oppName.textContent = labelForColor(topColor);
    dom.plyName.textContent = labelForColor(bottomColor);

    if (!status.over && turn === topColor) {
      dom.oppBar.classList.add('is-turn');
    } else {
      dom.oppBar.classList.remove('is-turn');
    }
    if (!status.over && turn === bottomColor) {
      dom.plyBar.classList.add('is-turn');
    } else {
      dom.plyBar.classList.remove('is-turn');
    }

    // AI thinking dot
    var aiColor = -humanColor;
    if (aiThinking && settings.mode === 'ai' && topColor === aiColor) {
      dom.aiThinking.classList.remove('is-hidden');
    } else {
      dom.aiThinking.classList.add('is-hidden');
    }

    // Captures & Material delta
    renderCaptureStrip(dom.oppCaptures, topColor === 1 ? mat.capByWhite : mat.capByBlack);
    renderCaptureStrip(dom.plyCaptures, bottomColor === 1 ? mat.capByWhite : mat.capByBlack);

    var topAdv = topColor === 1 ? mat.diff : -mat.diff;
    var botAdv = bottomColor === 1 ? mat.diff : -mat.diff;
    dom.oppMaterial.textContent = topAdv > 0 ? ('+' + topAdv) : '';
    dom.plyMaterial.textContent = botAdv > 0 ? ('+' + botAdv) : '';

    // Clocks
    if (clocks.enabled) {
      dom.oppClock.classList.remove('is-hidden');
      dom.plyClock.classList.remove('is-hidden');

      var topMs = topColor === 1 ? clocks.whiteMs : clocks.blackMs;
      var botMs = bottomColor === 1 ? clocks.whiteMs : clocks.blackMs;
      dom.oppClock.textContent = formatClock(topMs);
      dom.plyClock.textContent = formatClock(botMs);

      setClass(dom.oppClock, 'is-active', !status.over && !isReviewing() && turn === topColor);
      setClass(dom.plyClock, 'is-active', !status.over && !isReviewing() && turn === bottomColor);
      setClass(dom.oppClock, 'is-low', topMs > 0 && topMs <= 15000);
      setClass(dom.plyClock, 'is-low', botMs > 0 && botMs <= 15000);
    } else {
      dom.oppClock.classList.add('is-hidden');
      dom.plyClock.classList.add('is-hidden');
    }
  }

  function renderActionBar() {
    var histLen = game.getHistory().length;
    var cannotUndo = (histLen === 0 || isReviewing() ||
      (settings.mode === 'ai' && humanColor === -1 && histLen === 1 && !aiThinking));
    dom.movesCount.textContent = String(histLen);
    dom.btnUndo.disabled = cannotUndo;
    var status = getEffectiveStatus(game);
    dom.btnHint.disabled = (status.over || isReviewing() || !isHumanTurn() || aiThinking);

    if (isReviewing()) {
      dom.reviewBanner.classList.remove('is-hidden');
      dom.reviewBannerText.textContent = reviewPly === 0 ? 'Start position' : ('Move ' + reviewPly + ' / ' + histLen);
    } else {
      dom.reviewBanner.classList.add('is-hidden');
    }
  }

  function renderAll(fullPieceSync) {
    var dispGame = getDisplayedGame();
    renderSquares(dispGame);
    if (fullPieceSync) {
      syncPiecesFull(dispGame);
    }
    renderPlayerBars(dispGame);
    renderActionBar();
  }

  // Status & Turn Helpers
  function getEffectiveStatus(g) {
    if (gameOverOverride) return gameOverOverride;
    return g.getStatus();
  }

  function isGameOver() {
    return getEffectiveStatus(game).over;
  }

  function isHumanTurn() {
    if (isGameOver()) return false;
    if (settings.mode === 'pass') return true;
    return game.turn() === humanColor;
  }

  // Particle System
  function spawnBurst(sq, count, palette) {
    var pos = sqToVisRowCol(sq);
    var cx = (pos.visCol + 0.5) * sqSize;
    var cy = (pos.visRow + 0.5) * sqSize;
    var i;
    for (i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 1.4 + Math.random() * 3.8;
      particles.push({
        x: cx + (Math.random() - 0.5) * (sqSize * 0.25),
        y: cy + (Math.random() - 0.5) * (sqSize * 0.25),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        size: 2.2 + Math.random() * 3.2,
        life: 1.0,
        decay: 0.025 + Math.random() * 0.02,
        color: palette[i % palette.length]
      });
    }
    if (!particleRafId) {
      particleRafId = global.requestAnimationFrame(stepParticles);
    }
  }

  function stepParticles() {
    particleRafId = 0;
    if (!particleCtx) return;
    particleCtx.clearRect(0, 0, boardSize, boardSize);
    var alive = [];
    var i;
    for (i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.14;
      p.vx *= 0.97;
      p.life -= p.decay;
      if (p.life > 0) {
        particleCtx.globalAlpha = Math.max(0, p.life);
        particleCtx.fillStyle = p.color;
        particleCtx.beginPath();
        particleCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2, false);
        particleCtx.fill();
        alive.push(p);
      }
    }
    particleCtx.globalAlpha = 1;
    particles = alive;
    if (particles.length > 0) {
      particleRafId = global.requestAnimationFrame(stepParticles);
    }
  }

  // Move Execution & Sound
  function applyMove(moveReq, instantPieceSync) {
    var moverColor = game.turn();
    var preDestPiece = game.getPiece(moveReq.to);
    var rec = game.makeMove({
      from: moveReq.from,
      to: moveReq.to,
      promo: moveReq.promo || 0
    });
    if (!rec) {
      ShaeChess.Audio.playIllegal();
      renderAll(true);
      return null;
    }

    var isEnPassant = Math.abs(rec.piece) === 1 && (rec.from & 7) !== (rec.to & 7) && preDestPiece === 0;

    selectedSq = null;
    legalMovesForSelected = [];
    hintMove = null;
    reviewPly = null;

    if (instantPieceSync) {
      syncPiecesFull(game);
    } else {
      animateMoveOnBoard(rec, isEnPassant);
    }

    // Increment chess clock for the player who just moved
    if (clocks.enabled) {
      if (moverColor === 1) clocks.whiteMs += clocks.incMs;
      else clocks.blackMs += clocks.incMs;
      clocks.lastTickAt = Date.now();
      ensureClockRunning();
    }

    // Check game status, audio & particles
    var status = game.getStatus();
    var isCastle = Math.abs(rec.piece) === 6 && Math.abs((rec.from & 7) - (rec.to & 7)) === 2;
    var isCapture = (rec.captured && rec.captured !== 0) ||
      (Math.abs(rec.piece) === 1 && (rec.from & 7) !== (rec.to & 7));

    if (isCapture) {
      spawnBurst(rec.to, 16, ['#f5d58a', '#e8cfa4', '#c99449', '#ffffff']);
    }

    if (status.over) {
      stopClock();
      var wonFlag = null;
      if (status.result === '1-0' || status.result === 'white') {
        wonFlag = (settings.mode === 'ai') ? (humanColor === 1) : true;
      } else if (status.result === '0-1' || status.result === 'black') {
        wonFlag = (settings.mode === 'ai') ? (humanColor === -1) : true;
      }
      ShaeChess.Audio.playGameOver(wonFlag);
      if (status.reason === 'checkmate' && status.checkSquare >= 0) {
        spawnBurst(status.checkSquare, 42, ['#f6d478', '#e6584b', '#fff5dc', '#74c69d']);
      }
      renderAll(false);
      saveState();
      setTimeout(function () {
        openGameOverModal(status);
      }, 360);
      return rec;
    }

    if (status.inCheck) {
      ShaeChess.Audio.playCheck();
    } else if (isCastle) {
      ShaeChess.Audio.playCastle();
    } else if (isCapture) {
      ShaeChess.Audio.playCapture();
    } else {
      ShaeChess.Audio.playMove();
    }

    // Auto-flip in Pass & Play
    if (settings.mode === 'pass' && settings.autoFlip) {
      flipped = (game.turn() === -1);
      renderAll(true);
    } else {
      renderAll(false);
    }

    saveState();

    // Trigger AI if it's AI's turn
    if (settings.mode === 'ai' && game.turn() !== humanColor) {
      requestAiMove();
    }

    return rec;
  }

  // Selection & Legal Moves
  function selectSquare(sq) {
    selectedSq = sq;
    hintMove = null;
    legalMovesForSelected = game.generateLegalMoves({ from: sq, withSan: true }) || [];
    renderSquares(game);
  }

  function clearSelection() {
    selectedSq = null;
    legalMovesForSelected = [];
    renderSquares(game);
  }

  function findLegalMovesTo(toSq) {
    var matches = [];
    var i;
    for (i = 0; i < legalMovesForSelected.length; i++) {
      if (legalMovesForSelected[i].to === toSq) {
        matches.push(legalMovesForSelected[i]);
      }
    }
    return matches;
  }

  function handleMoveIntent(fromSq, toSq, fromDrag) {
    var moves = [];
    var allMoves = game.generateLegalMoves({ from: fromSq, withSan: true }) || [];
    var i;
    for (i = 0; i < allMoves.length; i++) {
      if (allMoves[i].to === toSq) {
        moves.push(allMoves[i]);
      }
    }
    if (moves.length === 0) return false;

    if (moves.length > 1 || (moves[0].promo && moves[0].promo !== 0)) {
      // Snap moving piece visually onto destination while user picks promotion
      if (pieceNodes[fromSq]) {
        setNodeTransform(pieceNodes[fromSq].el, toSq, false);
      }
      promoPending = { from: fromSq, to: toSq, moves: moves };
      openPromotionModal(game.turn(), moves);
      return true;
    }

    applyMove(moves[0], false);
    return true;
  }

  // Touch & Mouse Drag-and-Drop + Tap-to-Move
  function pointToSquare(clientX, clientY) {
    var rect = dom.boardContainer.getBoundingClientRect();
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) {
      return -1;
    }
    var visCol = Math.floor(x / sqSize);
    var visRow = Math.floor(y / sqSize);
    if (visCol < 0 || visCol > 7 || visRow < 0 || visRow > 7) {
      return -1;
    }
    return visRowColToSq(visRow, visCol);
  }

  function beginPress(clientX, clientY, isTouch, touchId) {
    ShaeChess.Audio.unlock();
    if (dragState) return;
    if (isReviewing() || isGameOver() || aiThinking || promoPending) return;
    if (!isHumanTurn()) return;

    var sq = pointToSquare(clientX, clientY);
    if (sq < 0) return;

    var piece = game.getPiece(sq);
    var turn = game.turn();
    var isOwnPiece = (piece !== 0) && ((piece > 0) === (turn > 0));

    if (isOwnPiece) {
      var wasAlreadySelected = (selectedSq === sq);
      selectSquare(sq);
      var node = pieceNodes[sq];
      if (!node) return;

      node.el.classList.add('is-dragging');
      if (!isTouch) {
        node.el.classList.add('is-mouse');
      }

      var rect = dom.boardContainer.getBoundingClientRect();
      setNodePixelPos(node.el, clientX - rect.left - sqSize * 0.5, clientY - rect.top - sqSize * 0.5);

      dragState = {
        mode: 'drag',
        isTouch: isTouch,
        touchId: touchId,
        originSq: sq,
        node: node,
        startX: clientX,
        startY: clientY,
        curX: clientX,
        curY: clientY,
        maxDist: 0,
        wasAlreadySelected: wasAlreadySelected,
        hoverSq: -1
      };
    } else if (selectedSq !== null) {
      var destMatches = findLegalMovesTo(sq);
      if (destMatches.length > 0) {
        dragState = {
          mode: 'tap-dest',
          isTouch: isTouch,
          touchId: touchId,
          originSq: sq,
          startX: clientX,
          startY: clientY,
          curX: clientX,
          curY: clientY,
          maxDist: 0,
          hoverSq: sq
        };
        renderSquares(game);
      } else {
        clearSelection();
      }
    }
  }

  function movePress(clientX, clientY) {
    if (!dragState) return;
    dragState.curX = clientX;
    dragState.curY = clientY;
    var dx = clientX - dragState.startX;
    var dy = clientY - dragState.startY;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > dragState.maxDist) {
      dragState.maxDist = dist;
    }

    if (dragState.mode === 'drag') {
      var rect = dom.boardContainer.getBoundingClientRect();
      setNodePixelPos(dragState.node.el, clientX - rect.left - sqSize * 0.5, clientY - rect.top - sqSize * 0.5);

      if (dragState.maxDist >= 6) {
        var evalY = clientY - (dragState.isTouch ? 14 : 0);
        var hover = pointToSquare(clientX, evalY);
        if (hover !== dragState.hoverSq) {
          dragState.hoverSq = hover;
          renderSquares(game);
        }
      }
    }
  }

  function endPress(cancelled) {
    if (!dragState) return;
    var st = dragState;
    dragState = null;

    if (st.mode === 'tap-dest') {
      if (!cancelled) {
        var relSq = pointToSquare(st.curX, st.curY);
        if (relSq === st.originSq && findLegalMovesTo(relSq).length > 0) {
          handleMoveIntent(selectedSq, relSq, false);
          return;
        }
      }
      clearSelection();
      return;
    }

    // mode === 'drag'
    var node = st.node;
    node.el.classList.remove('is-dragging');
    node.el.classList.remove('is-mouse');

    if (cancelled) {
      setNodeTransform(node.el, st.originSq, false);
      renderSquares(game);
      return;
    }

    if (st.maxDist < 6) {
      // Quick tap on piece
      setNodeTransform(node.el, st.originSq, false);
      if (st.wasAlreadySelected) {
        clearSelection();
      } else {
        renderSquares(game);
      }
      return;
    }

    var dropY = st.curY - (st.isTouch ? 14 : 0);
    var targetSq = pointToSquare(st.curX, dropY);
    if (targetSq >= 0 && targetSq !== st.originSq && findLegalMovesTo(targetSq).length > 0) {
      handleMoveIntent(st.originSq, targetSq, true);
    } else {
      // Spring smoothly back to origin
      setNodeTransform(node.el, st.originSq, false);
      renderSquares(game);
      if (targetSq >= 0 && targetSq !== st.originSq) {
        ShaeChess.Audio.playIllegal();
      }
    }
  }

  function bindBoardInput() {
    dom.boardContainer.addEventListener('touchstart', function (e) {
      e.preventDefault();
      if (dragState) return;
      var t = e.changedTouches[0];
      if (!t) return;
      beginPress(t.clientX, t.clientY, true, t.identifier);
    }, PASSIVE_FALSE);

    global.addEventListener('touchmove', function (e) {
      if (!dragState || !dragState.isTouch) return;
      var i;
      for (i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === dragState.touchId) {
          e.preventDefault();
          movePress(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
          break;
        }
      }
    }, PASSIVE_FALSE);

    global.addEventListener('touchend', function (e) {
      if (!dragState || !dragState.isTouch) return;
      var i;
      for (i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === dragState.touchId) {
          e.preventDefault();
          endPress(false);
          break;
        }
      }
    }, PASSIVE_FALSE);

    global.addEventListener('touchcancel', function (e) {
      if (!dragState || !dragState.isTouch) return;
      endPress(true);
    }, PASSIVE_FALSE);

    dom.boardContainer.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      beginPress(e.clientX, e.clientY, false, -1);
    });

    global.addEventListener('mousemove', function (e) {
      if (!dragState || dragState.isTouch) return;
      movePress(e.clientX, e.clientY);
    });

    global.addEventListener('mouseup', function (e) {
      if (!dragState || dragState.isTouch) return;
      endPress(false);
    });
  }

  // AI Worker & Main-Thread Fallback
  function initWorker() {
    if (typeof global.Worker === 'undefined') {
      workerFailed = true;
      return;
    }
    try {
      aiWorker = new global.Worker('js/worker.js');
      aiWorker.onmessage = function (e) {
        var data = e.data || {};
        if (data.id !== activeAiReqId) return;
        var purpose = activeAiPurpose;
        activeAiPurpose = null;
        aiThinking = false;

        if (data.error || !data.result || !data.result.move) {
          runMainThreadAiFallback(purpose);
          return;
        }
        handleAiResult(data.result.move, purpose);
      };
      aiWorker.onerror = function () {
        workerFailed = true;
        aiWorker = null;
        if (aiThinking && activeAiPurpose) {
          var purpose = activeAiPurpose;
          activeAiPurpose = null;
          aiThinking = false;
          runMainThreadAiFallback(purpose);
        }
      };
    } catch (err) {
      workerFailed = true;
      aiWorker = null;
    }
  }

  function cancelPendingAi() {
    activeAiReqId = ++aiReqCounter;
    activeAiPurpose = null;
    aiThinking = false;
  }

  function getHistoryMovesForWorker() {
    var hist = game.getHistory();
    var out = [];
    var i;
    for (i = 0; i < hist.length; i++) {
      out.push({
        from: hist[i].from,
        to: hist[i].to,
        promo: hist[i].promo || 0
      });
    }
    return out;
  }

  function getAiTimeLimit(diff) {
    if (diff === 'beginner') return 250;
    if (diff === 'casual') return 550;
    if (diff === 'club') return 1100;
    if (diff === 'master') return 1800;
    return 600;
  }

  function runMainThreadAiFallback(purpose) {
    var reqId = ++aiReqCounter;
    activeAiReqId = reqId;
    activeAiPurpose = purpose;
    aiThinking = true;
    renderPlayerBars(getDisplayedGame());
    renderActionBar();

    var diff = purpose === 'hint' ? 'club' : settings.difficulty;
    var limit = purpose === 'hint' ? 650 : getAiTimeLimit(diff);

    setTimeout(function () {
      if (reqId !== activeAiReqId) return;
      aiThinking = false;
      activeAiPurpose = null;
      var move = null;
      try {
        if (ShaeChess.AI && typeof ShaeChess.AI.findBestMove === 'function') {
          var res = ShaeChess.AI.findBestMove(game, { difficulty: diff, timeLimitMs: limit });
          move = res && res.move ? res.move : res;
        }
      } catch (err) {
        move = null;
      }
      if (!move) {
        var legal = game.generateLegalMoves();
        if (legal && legal.length > 0) move = legal[0];
      }
      if (move) {
        handleAiResult(move, purpose);
      } else {
        renderPlayerBars(getDisplayedGame());
        renderActionBar();
      }
    }, 65);
  }

  function requestAiSearch(purpose) {
    if (isGameOver()) return;
    var reqId = ++aiReqCounter;
    activeAiReqId = reqId;
    activeAiPurpose = purpose;
    aiThinking = true;
    renderPlayerBars(getDisplayedGame());
    renderActionBar();

    var diff = purpose === 'hint' ? 'club' : settings.difficulty;
    var limit = purpose === 'hint' ? 650 : getAiTimeLimit(diff);

    if (aiWorker && !workerFailed) {
      try {
        aiWorker.postMessage({
          id: reqId,
          fen: game.toFen(),
          historyMoves: getHistoryMovesForWorker(),
          difficulty: diff,
          timeLimitMs: limit
        });
        return;
      } catch (err) {
        workerFailed = true;
      }
    }
    runMainThreadAiFallback(purpose);
  }

  function requestAiMove() {
    requestAiSearch('move');
  }

  function requestHint() {
    if (isGameOver() || isReviewing() || !isHumanTurn() || aiThinking) return;
    requestAiSearch('hint');
  }

  function handleAiResult(move, purpose) {
    if (isGameOver()) {
      renderAll(false);
      return;
    }
    if (purpose === 'hint') {
      hintMove = { from: move.from, to: move.to };
      renderAll(false);
      return;
    }
    if (settings.mode === 'ai' && game.turn() !== humanColor) {
      applyMove({ from: move.from, to: move.to, promo: move.promo || 0 }, false);
    } else {
      renderAll(false);
    }
  }

  // Chess Clock Timer
  function resetClocksForControl(tcKey) {
    stopClock();
    var tc = TIME_CONTROLS[tcKey] || TIME_CONTROLS['0+0'];
    clocks.enabled = tc.baseMs > 0;
    clocks.whiteMs = tc.baseMs;
    clocks.blackMs = tc.baseMs;
    clocks.incMs = tc.incMs;
    clocks.lastTickAt = 0;
  }

  function stopClock() {
    if (clockIntervalId) {
      global.clearInterval(clockIntervalId);
      clockIntervalId = null;
    }
    clocks.lastTickAt = 0;
  }

  function tickClock() {
    if (!clocks.enabled || isGameOver() || isReviewing()) return;
    var now = Date.now();
    if (!clocks.lastTickAt) {
      clocks.lastTickAt = now;
      return;
    }
    var delta = now - clocks.lastTickAt;
    clocks.lastTickAt = now;

    var turn = game.turn();
    if (turn === 1) {
      clocks.whiteMs = Math.max(0, clocks.whiteMs - delta);
      if (clocks.whiteMs === 0) {
        onClockTimeout(1);
        return;
      }
    } else {
      clocks.blackMs = Math.max(0, clocks.blackMs - delta);
      if (clocks.blackMs === 0) {
        onClockTimeout(-1);
        return;
      }
    }
    renderPlayerBars(getDisplayedGame());
  }

  function ensureClockRunning() {
    if (!clocks.enabled || isGameOver()) return;
    if (game.getHistory().length === 0 && !(settings.mode === 'ai' && humanColor === -1)) {
      return;
    }
    if (!clocks.lastTickAt) {
      clocks.lastTickAt = Date.now();
    }
    if (!clockIntervalId) {
      clockIntervalId = global.setInterval(tickClock, 100);
    }
  }

  function onClockTimeout(flaggedColor) {
    stopClock();
    cancelPendingAi();
    dragState = null;
    promoPending = null;
    closeAllModals();

    var result = flaggedColor === 1 ? '0-1' : '1-0';
    gameOverOverride = {
      over: true,
      result: result,
      reason: 'timeout',
      inCheck: false,
      checkSquare: -1
    };

    var wonFlag = (settings.mode === 'ai') ? (flaggedColor !== humanColor) : true;
    ShaeChess.Audio.playGameOver(wonFlag);
    renderAll(false);
    saveState();
    openGameOverModal(gameOverOverride);
  }

  // Modals
  function showModal(modalEl) {
    dom.modalBackdrop.classList.remove('is-hidden');
    dom.modalBackdrop.setAttribute('aria-hidden', 'false');
    var cards = [dom.modalPromotion, dom.modalSettings, dom.modalMoves, dom.modalGameOver, dom.modalInfo];
    var i;
    for (i = 0; i < cards.length; i++) {
      if (cards[i] === modalEl) {
        cards[i].classList.remove('is-hidden');
      } else {
        cards[i].classList.add('is-hidden');
      }
    }
  }

  function closeAllModals() {
    if (promoPending) {
      promoPending = null;
      renderAll(true);
    }
    dom.modalBackdrop.classList.add('is-hidden');
    dom.modalBackdrop.setAttribute('aria-hidden', 'true');
  }

  function openPromotionModal(turnColor, legalPromoMoves) {
    dom.promoChoices.innerHTML = '';
    var order = [5, 4, 3, 2]; // Q, R, B, N
    var i;
    for (i = 0; i < order.length; i++) {
      (function (absType) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'promo-btn';
        btn.setAttribute('aria-label', ShaeChess.Pieces.getSymbolName(turnColor * absType));
        btn.appendChild(ShaeChess.Pieces.createElement(turnColor * absType));
        btn.addEventListener('click', function () {
          if (!promoPending) return;
          var chosen = null;
          var j;
          for (j = 0; j < promoPending.moves.length; j++) {
            if (Math.abs(promoPending.moves[j].promo) === absType) {
              chosen = promoPending.moves[j];
              break;
            }
          }
          if (!chosen) {
            chosen = { from: promoPending.from, to: promoPending.to, promo: turnColor * absType };
          }
          promoPending = null;
          closeAllModals();
          applyMove(chosen, false);
        });
        dom.promoChoices.appendChild(btn);
      })(order[i]);
    }
    showModal(dom.modalPromotion);
  }

  function syncSettingsModalUI(s) {
    function setSeg(container, val) {
      var btns = container.querySelectorAll('.seg-btn');
      var i;
      for (i = 0; i < btns.length; i++) {
        setClass(btns[i], 'is-active', btns[i].getAttribute('data-val') === val);
      }
    }
    setSeg(dom.optMode, s.mode);
    setSeg(dom.optSide, s.sidePref);
    setSeg(dom.optDiff, s.difficulty);
    setSeg(dom.optTime, s.timeControl);
    setSeg(dom.optTheme, s.theme);

    var isAi = (s.mode === 'ai');
    setClass(dom.groupSide, 'is-disabled', !isAi);
    setClass(dom.groupDiff, 'is-disabled', !isAi);
    dom.chkSound.checked = !ShaeChess.Audio.isMuted();
    dom.chkAutoflip.checked = !!s.autoFlip;
  }

  function openSettingsModal() {
    draftSettings = cloneSettings(settings);
    syncSettingsModalUI(draftSettings);
    showModal(dom.modalSettings);
  }

  function bindSegmentedControl(container, key, onChange) {
    container.addEventListener('click', function (e) {
      var btn = e.target;
      while (btn && btn !== container && !btn.classList.contains('seg-btn')) {
        btn = btn.parentNode;
      }
      if (!btn || btn === container) return;
      var val = btn.getAttribute('data-val');
      if (!val || !draftSettings) return;
      draftSettings[key] = val;
      syncSettingsModalUI(draftSettings);
      if (onChange) onChange(val);
    });
  }

  function openMovesModal() {
    renderMovesModalList();
    showModal(dom.modalMoves);
  }

  function renderMovesModalList() {
    var hist = game.getHistory();
    var activePly = (reviewPly === null) ? hist.length : reviewPly;
    dom.scrubLabel.textContent = (activePly === hist.length) ? 'Live' : ('Move ' + activePly + ' / ' + hist.length);

    dom.btnScrubStart.disabled = (activePly <= 0);
    dom.btnScrubPrev.disabled = (activePly <= 0);
    dom.btnScrubNext.disabled = (activePly >= hist.length);
    dom.btnScrubLive.disabled = (activePly >= hist.length);

    dom.movesList.innerHTML = '';
    if (hist.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'moves-empty';
      empty.textContent = 'No moves played yet.';
      dom.movesList.appendChild(empty);
      return;
    }

    var i;
    for (i = 0; i < hist.length; i += 2) {
      var row = document.createElement('div');
      row.className = 'move-row';

      var num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = ((i >> 1) + 1) + '.';
      row.appendChild(num);

      (function (plyW, sanW) {
        var btnW = document.createElement('button');
        btnW.type = 'button';
        btnW.className = 'move-ply-btn' + (activePly === plyW ? ' is-current' : '');
        btnW.textContent = sanW || '...';
        btnW.addEventListener('click', function () {
          jumpToPly(plyW);
        });
        row.appendChild(btnW);
      })(i + 1, hist[i].san);

      if (i + 1 < hist.length) {
        (function (plyB, sanB) {
          var btnB = document.createElement('button');
          btnB.type = 'button';
          btnB.className = 'move-ply-btn' + (activePly === plyB ? ' is-current' : '');
          btnB.textContent = sanB || '...';
          btnB.addEventListener('click', function () {
            jumpToPly(plyB);
          });
          row.appendChild(btnB);
        })(i + 2, hist[i + 1].san);
      } else {
        var spacer = document.createElement('span');
        spacer.className = 'move-ply-btn';
        row.appendChild(spacer);
      }

      dom.movesList.appendChild(row);
    }

    // Scroll active move into view if needed
    var curEl = dom.movesList.querySelector('.is-current');
    if (curEl && typeof curEl.scrollIntoView === 'function') {
      try { curEl.scrollIntoView(false); } catch (e) {}
    }
  }

  function jumpToPly(ply) {
    var histLen = game.getHistory().length;
    var clamped = Math.max(0, Math.min(histLen, ply));
    reviewPly = (clamped === histLen) ? null : clamped;
    selectedSq = null;
    legalMovesForSelected = [];
    renderAll(true);
    if (!dom.modalMoves.classList.contains('is-hidden')) {
      renderMovesModalList();
    }
  }

  function openGameOverModal(status) {
    var result = status.result || '1/2-1/2';
    var badge = '1/2 \u2013 1/2';
    var title = 'Draw';

    if (result === '1-0' || result === 'white') {
      badge = '1 \u2013 0';
      if (settings.mode === 'ai') {
        title = (humanColor === 1) ? 'You Win!' : 'AI Wins';
      } else {
        title = 'White Wins';
      }
    } else if (result === '0-1' || result === 'black') {
      badge = '0 \u2013 1';
      if (settings.mode === 'ai') {
        title = (humanColor === -1) ? 'You Win!' : 'AI Wins';
      } else {
        title = 'Black Wins';
      }
    }

    var reasonMap = {
      checkmate: 'Checkmate',
      stalemate: 'Stalemate',
      threefold: 'Threefold Repetition',
      repetition: 'Threefold Repetition',
      insufficient_material: 'Insufficient Material',
      insufficient: 'Insufficient Material',
      'fifty-move': '50-Move Rule',
      fifty_move: '50-Move Rule',
      timeout: 'Time Expired'
    };

    dom.goBadge.textContent = badge;
    dom.goTitle.textContent = title;
    dom.goReason.textContent = reasonMap[status.reason] || status.reason || 'Game Complete';
    var plies = game.getHistory().length;
    var fullMoves = Math.ceil(plies / 2);
    dom.goMeta.textContent = fullMoves + (fullMoves === 1 ? ' move' : ' moves');
    showModal(dom.modalGameOver);
  }

  function openInfoModal() {
    updateNetworkAndSwUI();
    showModal(dom.modalInfo);
  }

  // Clipboard Copy (iOS 12 Safe)
  function copyText(text, label) {
    var ok = false;
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);

    if (ok) {
      showCopyToast((label || 'Copied') + ' copied!');
      return;
    }
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      global.navigator.clipboard.writeText(text).then(function () {
        showCopyToast((label || 'Copied') + ' copied!');
      }, function () {
        showCopyToast('Copy failed on this browser');
      });
    } else {
      showCopyToast('Copy unavailable');
    }
  }

  function showCopyToast(msg) {
    dom.copyToast.textContent = msg;
    dom.copyToast.classList.remove('is-hidden');
    if (copyToastTimer) global.clearTimeout(copyToastTimer);
    copyToastTimer = global.setTimeout(function () {
      dom.copyToast.classList.add('is-hidden');
    }, 1800);
  }

  // New Game / Undo / Flip
  function startNewGame(newSettings) {
    cancelPendingAi();
    stopClock();
    if (newSettings) {
      settings = cloneSettings(newSettings);
    }
    applyTheme(settings.theme);

    if (settings.mode === 'ai') {
      if (settings.sidePref === 'white') humanColor = 1;
      else if (settings.sidePref === 'black') humanColor = -1;
      else humanColor = Math.random() < 0.5 ? 1 : -1;
      flipped = (humanColor === -1);
    } else {
      humanColor = 1;
      flipped = false;
    }

    game.reset();
    gameOverOverride = null;
    selectedSq = null;
    legalMovesForSelected = [];
    hintMove = null;
    reviewPly = null;
    promoPending = null;
    resetClocksForControl(settings.timeControl);

    closeAllModals();
    renderAll(true);
    saveState();

    if (settings.mode === 'ai' && game.turn() !== humanColor) {
      ensureClockRunning();
      requestAiMove();
    }
  }

  function undoLastAction() {
    if (isReviewing() || promoPending) return;
    var hist = game.getHistory();
    if (hist.length === 0) return;

    var wasThinking = aiThinking;
    cancelPendingAi();
    gameOverOverride = null;
    selectedSq = null;
    legalMovesForSelected = [];
    hintMove = null;

    if (settings.mode === 'ai') {
      if (wasThinking) {
        // AI was thinking -> undo just human's last move
        game.undoMove();
      } else if (game.turn() === humanColor && hist.length >= 2) {
        // Undo AI reply + human move
        game.undoMove();
        game.undoMove();
      } else {
        game.undoMove();
      }
    } else {
      game.undoMove();
      if (settings.autoFlip) {
        flipped = (game.turn() === -1);
      }
    }

    ShaeChess.Audio.playMove();
    renderAll(true);
    saveState();
    ensureClockRunning();
    if (settings.mode === 'ai' && game.turn() !== humanColor) {
      requestAiMove();
    }
  }

  function flipBoard() {
    flipped = !flipped;
    renderAll(true);
    saveState();
  }

  // Persistence (localStorage wrapped in try/catch)
  function saveState() {
    try {
      if (!global.localStorage || !game) return;
      var hist = game.getHistory();
      var compactHist = [];
      var i;
      for (i = 0; i < hist.length; i++) {
        compactHist.push({
          from: hist[i].from,
          to: hist[i].to,
          promo: hist[i].promo || 0
        });
      }
      var payload = {
        settings: settings,
        humanColor: humanColor,
        flipped: flipped,
        moves: compactHist,
        clocks: {
          enabled: clocks.enabled,
          whiteMs: clocks.whiteMs,
          blackMs: clocks.blackMs,
          incMs: clocks.incMs
        },
        gameOverOverride: gameOverOverride
      };
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }

  function loadState() {
    try {
      if (!global.localStorage) return false;
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var data = JSON.parse(raw);
      if (!data || !data.settings) return false;

      settings = cloneSettings(data.settings);
      humanColor = (data.humanColor === -1) ? -1 : 1;
      flipped = !!data.flipped;
      gameOverOverride = data.gameOverOverride || null;

      game = new ShaeChess.Engine();
      var moves = data.moves || [];
      var i;
      for (i = 0; i < moves.length; i++) {
        if (!game.makeMove({ from: moves[i].from, to: moves[i].to, promo: moves[i].promo || 0 })) {
          break;
        }
      }

      if (data.clocks && data.clocks.enabled) {
        clocks.enabled = true;
        clocks.whiteMs = typeof data.clocks.whiteMs === 'number' ? data.clocks.whiteMs : 300000;
        clocks.blackMs = typeof data.clocks.blackMs === 'number' ? data.clocks.blackMs : 300000;
        clocks.incMs = data.clocks.incMs || 0;
        clocks.lastTickAt = 0;
      } else {
        resetClocksForControl(settings.timeControl);
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  // Service Worker & Online/Offline Status
  function updateNetworkAndSwUI() {
    var online = (typeof navigator.onLine === 'boolean') ? navigator.onLine : true;
    setClass(dom.offlinePill, 'is-offline', !online);

    if (!online) {
      dom.offlinePillText.textContent = 'Offline';
    } else if (swStatusText.indexOf('Cached') === 0) {
      dom.offlinePillText.textContent = 'Offline Ready';
    } else {
      dom.offlinePillText.textContent = 'Online';
    }

    if (dom.infoNetStatus) {
      dom.infoNetStatus.textContent = online ? 'Online' : 'Offline (Local Mode)';
    }
    if (dom.infoSwStatus) {
      dom.infoSwStatus.textContent = swStatusText;
    }
  }

  function registerServiceWorker() {
    if (global.location && global.location.protocol === 'file:') {
      swStatusText = 'Local file:// (serve via HTTP/HTTPS for PWA cache)';
      updateNetworkAndSwUI();
      return;
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator &&
        typeof navigator.serviceWorker.register === 'function') {
      swStatusText = 'Installing cache...';
      updateNetworkAndSwUI();
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        if (reg && reg.active) {
          swStatusText = 'Cached & Ready for Offline';
        } else {
          swStatusText = 'Caching for Offline...';
        }
        updateNetworkAndSwUI();
      }).catch(function () {
        swStatusText = 'Cache unavailable';
        updateNetworkAndSwUI();
      });
      if (navigator.serviceWorker.ready && typeof navigator.serviceWorker.ready.then === 'function') {
        navigator.serviceWorker.ready.then(function () {
          swStatusText = 'Cached & Ready for Offline';
          updateNetworkAndSwUI();
        }).catch(function () {});
      }
    } else {
      swStatusText = 'Service Worker unsupported';
      updateNetworkAndSwUI();
    }
  }

  // Event Wiring
  function bindUiControls() {
    dom.btnSound.addEventListener('click', function () {
      ShaeChess.Audio.unlock();
      ShaeChess.Audio.setMuted(!ShaeChess.Audio.isMuted());
      updateSoundIcons();
    });

    dom.btnSettings.addEventListener('click', openSettingsModal);
    dom.btnNew.addEventListener('click', openSettingsModal);
    dom.btnInfo.addEventListener('click', openInfoModal);
    dom.offlinePill.addEventListener('click', openInfoModal);

    dom.btnUndo.addEventListener('click', undoLastAction);
    dom.btnHint.addEventListener('click', requestHint);
    dom.btnFlip.addEventListener('click', flipBoard);
    dom.btnMoves.addEventListener('click', openMovesModal);
    dom.btnReviewLive.addEventListener('click', function () {
      jumpToPly(game.getHistory().length);
    });

    // Settings Modal
    bindSegmentedControl(dom.optMode, 'mode');
    bindSegmentedControl(dom.optSide, 'sidePref');
    bindSegmentedControl(dom.optDiff, 'difficulty');
    bindSegmentedControl(dom.optTime, 'timeControl');
    bindSegmentedControl(dom.optTheme, 'theme', function (val) {
      settings.theme = val;
      applyTheme(val);
      saveState();
    });

    dom.chkSound.addEventListener('change', function () {
      ShaeChess.Audio.setMuted(!dom.chkSound.checked);
      updateSoundIcons();
    });

    dom.chkAutoflip.addEventListener('change', function () {
      if (draftSettings) draftSettings.autoFlip = dom.chkAutoflip.checked;
      settings.autoFlip = dom.chkAutoflip.checked;
      saveState();
    });

    dom.btnSettingsClose.addEventListener('click', closeAllModals);
    dom.btnResumeGame.addEventListener('click', function () {
      if (draftSettings) {
        settings.theme = draftSettings.theme;
        settings.autoFlip = draftSettings.autoFlip;
        applyTheme(settings.theme);
        saveState();
      }
      closeAllModals();
    });
    dom.btnStartGame.addEventListener('click', function () {
      startNewGame(draftSettings || settings);
    });

    // Moves Modal
    dom.btnMovesClose.addEventListener('click', closeAllModals);
    dom.btnScrubStart.addEventListener('click', function () { jumpToPly(0); });
    dom.btnScrubPrev.addEventListener('click', function () {
      var cur = (reviewPly === null) ? game.getHistory().length : reviewPly;
      jumpToPly(cur - 1);
    });
    dom.btnScrubNext.addEventListener('click', function () {
      var cur = (reviewPly === null) ? game.getHistory().length : reviewPly;
      jumpToPly(cur + 1);
    });
    dom.btnScrubLive.addEventListener('click', function () {
      jumpToPly(game.getHistory().length);
    });

    dom.btnCopyFen.addEventListener('click', function () {
      copyText(getDisplayedGame().toFen(), 'FEN');
    });
    dom.btnCopyPgn.addEventListener('click', function () {
      var wName = settings.mode === 'ai' ? (humanColor === 1 ? 'Player' : 'Shae AI (' + settings.difficulty + ')') : 'White';
      var bName = settings.mode === 'ai' ? (humanColor === -1 ? 'Player' : 'Shae AI (' + settings.difficulty + ')') : 'Black';
      var pgn = '';
      if (typeof game.toPgn === 'function') {
        pgn = game.toPgn({ Event: 'Shae Chess', Site: 'Offline', White: wName, Black: bName });
      } else {
        pgn = game.toFen();
      }
      copyText(pgn, 'PGN');
    });

    // Game Over Modal
    dom.btnGoRematch.addEventListener('click', function () {
      startNewGame(settings);
    });
    dom.btnGoSwap.addEventListener('click', function () {
      if (settings.mode === 'ai') {
        settings.sidePref = (humanColor === 1) ? 'black' : 'white';
      }
      startNewGame(settings);
    });
    dom.btnGoReview.addEventListener('click', function () {
      closeAllModals();
    });

    // Info Modal
    dom.btnInfoClose.addEventListener('click', closeAllModals);
    dom.btnInfoDone.addEventListener('click', closeAllModals);

    // Backdrop tap dismiss
    dom.modalBackdrop.addEventListener('click', function (e) {
      if (e.target === dom.modalBackdrop) {
        closeAllModals();
      }
    });

    // Viewport resize / iOS Safari URL bar transitions
    var resizeTimer = null;
    function onResize() {
      if (resizeTimer) global.clearTimeout(resizeTimer);
      resizeTimer = global.setTimeout(layoutBoard, 40);
    }
    global.addEventListener('resize', onResize);
    global.addEventListener('orientationchange', function () {
      setTimeout(layoutBoard, 120);
    });

    global.addEventListener('online', updateNetworkAndSwUI);
    global.addEventListener('offline', updateNetworkAndSwUI);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        saveState();
        if (clocks.enabled) clocks.lastTickAt = 0;
      } else {
        ensureClockRunning();
      }
    });
  }

  // Initialization
  function init() {
    cacheDom();
    ShaeChess.Pieces.preload();
    buildBoardSquares();
    updateSoundIcons();
    bindUiControls();
    bindBoardInput();
    initWorker();
    registerServiceWorker();

    if (typeof ShaeChess.Engine !== 'function') {
      layoutBoard();
      return;
    }

    var restored = loadState();
    if (!restored) {
      game = new ShaeChess.Engine();
      resetClocksForControl(settings.timeControl);
    }

    applyTheme(settings.theme);
    layoutBoard();
    renderAll(true);

    if (isGameOver()) {
      openGameOverModal(getEffectiveStatus(game));
    } else {
      ensureClockRunning();
      if (settings.mode === 'ai' && game.turn() !== humanColor) {
        requestAiMove();
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
