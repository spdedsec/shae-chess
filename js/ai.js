(function (root) {
  'use strict';

  var ShaeChess = root.ShaeChess || (root.ShaeChess = {});
  if (!ShaeChess.Engine && typeof require === 'function') {
    require('./engine.js');
  }
  var Engine = ShaeChess.Engine;

  var WHITE = Engine.WHITE;
  var BLACK = Engine.BLACK;
  var PAWN = Engine.PAWN;
  var KNIGHT = Engine.KNIGHT;
  var BISHOP = Engine.BISHOP;
  var ROOK = Engine.ROOK;
  var QUEEN = Engine.QUEEN;
  var KING = Engine.KING;

  var FLAG_EP = Engine.FLAG_EP;
  var FLAG_PROMO = Engine.FLAG_PROMO;

  var MATE_SCORE = 30000;
  var MATE_THRESHOLD = 29000;
  var INF = 32000;
  var MAX_PLY = 64;
  var MAX_MOVES = 256;

  var DIFFICULTIES = {
    beginner: { id: 'beginner', label: 'Beginner', elo: '~800', maxDepth: 2, timeMs: 120, randomness: 55 },
    casual: { id: 'casual', label: 'Casual', elo: '~1200', maxDepth: 3, timeMs: 280, randomness: 16 },
    club: { id: 'club', label: 'Club', elo: '~1600', maxDepth: 5, timeMs: 750, randomness: 4 },
    master: { id: 'master', label: 'Master', elo: '~1950', maxDepth: 7, timeMs: 1500, randomness: 0 }
  };

  // Material values (MG / EG) indexed by piece type 0..6
  var MG_VAL = [0, 100, 320, 330, 500, 900, 0];
  var EG_VAL = [0, 110, 310, 335, 525, 925, 0];
  var PHASE_WEIGHTS = [0, 0, 1, 1, 2, 4, 0];
  var MAX_PHASE = 24;

  // MVV-LVA victim/attacker scores
  var VICTIM_SCORE = [0, 100, 320, 330, 500, 900, 1000];
  var ATTACKER_SCORE = [0, 1, 2, 3, 4, 5, 6];

  // Piece-Square Tables (row 0 = rank 8, row 7 = rank 1, White perspective)
  var MG_PST_PAWN = [
     0,   0,   0,   0,   0,   0,   0,   0,
    50,  50,  50,  50,  50,  50,  50,  50,
    10,  10,  20,  30,  30,  20,  10,  10,
     5,   5,  10,  27,  27,  10,   5,   5,
     0,   0,   0,  24,  24,   0,   0,   0,
     5,  -5, -10,   0,   0, -10,  -5,   5,
     5,  10,  10, -24, -24,  10,  10,   5,
     0,   0,   0,   0,   0,   0,   0,   0
  ];

  var EG_PST_PAWN = [
     0,   0,   0,   0,   0,   0,   0,   0,
    80,  80,  80,  80,  80,  80,  80,  80,
    50,  50,  50,  50,  50,  50,  50,  50,
    30,  30,  30,  30,  30,  30,  30,  30,
    15,  15,  15,  15,  15,  15,  15,  15,
     5,   5,   5,   5,   5,   5,   5,   5,
     0,   0,   0,   0,   0,   0,   0,   0,
     0,   0,   0,   0,   0,   0,   0,   0
  ];

  var MG_PST_KNIGHT = [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20,   0,   0,   0,   0, -20, -40,
    -30,   0,  10,  15,  15,  10,   0, -30,
    -30,   5,  15,  20,  20,  15,   5, -30,
    -30,   0,  15,  20,  20,  15,   0, -30,
    -30,   5,  12,  15,  15,  12,   5, -30,
    -40, -20,   0,   5,   5,   0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50
  ];

  var EG_PST_KNIGHT = [
    -40, -30, -20, -20, -20, -20, -30, -40,
    -30, -15,   0,   5,   5,   0, -15, -30,
    -20,   0,  10,  15,  15,  10,   0, -20,
    -20,   5,  15,  20,  20,  15,   5, -20,
    -20,   5,  15,  20,  20,  15,   5, -20,
    -20,   0,  10,  15,  15,  10,   0, -20,
    -30, -15,   0,   5,   5,   0, -15, -30,
    -40, -30, -20, -20, -20, -20, -30, -40
  ];

  var MG_PST_BISHOP = [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10,   0,   0,   0,   0,   0,   0, -10,
    -10,   0,   8,  12,  12,   8,   0, -10,
    -10,   6,   6,  12,  12,   6,   6, -10,
    -10,   0,  12,  12,  12,  12,   0, -10,
    -10,  10,  10,  10,  10,  10,  10, -10,
    -10,   8,   0,   0,   0,   0,   8, -10,
    -20, -10, -10, -10, -10, -10, -10, -20
  ];

  var EG_PST_BISHOP = [
    -15,  -5,  -5,  -5,  -5,  -5,  -5, -15,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   8,  10,  10,   8,   0,  -5,
     -5,   4,   8,  12,  12,   8,   4,  -5,
     -5,   4,   8,  12,  12,   8,   4,  -5,
     -5,   0,   8,  10,  10,   8,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
    -15,  -5,  -5,  -5,  -5,  -5,  -5, -15
  ];

  var MG_PST_ROOK = [
      0,   0,   0,   0,   0,   0,   0,   0,
      5,  10,  10,  10,  10,  10,  10,   5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
     -5,   0,   0,   0,   0,   0,   0,  -5,
      0,   0,   0,   6,   6,   0,   0,   0
  ];

  var EG_PST_ROOK = [
      5,   5,   5,   5,   5,   5,   5,   5,
     10,  10,  10,  10,  10,  10,  10,  10,
      0,   0,   0,   0,   0,   0,   0,   0,
      0,   0,   0,   0,   0,   0,   0,   0,
      0,   0,   0,   0,   0,   0,   0,   0,
      0,   0,   0,   0,   0,   0,   0,   0,
      0,   0,   0,   0,   0,   0,   0,   0,
      0,   0,   0,   4,   4,   0,   0,   0
  ];

  var MG_PST_QUEEN = [
    -20, -10, -10,  -5,  -5, -10, -10, -20,
    -10,   0,   0,   0,   0,   0,   0, -10,
    -10,   0,   5,   5,   5,   5,   0, -10,
     -5,   0,   5,   5,   5,   5,   0,  -5,
      0,   0,   5,   5,   5,   5,   0,  -5,
    -10,   5,   5,   5,   5,   5,   0, -10,
    -10,   0,   5,   0,   0,   0,   0, -10,
    -20, -10, -10,  -5,  -5, -10, -10, -20
  ];

  var EG_PST_QUEEN = [
    -20, -10, -10,  -5,  -5, -10, -10, -20,
    -10,   0,   0,   0,   0,   0,   0, -10,
    -10,   0,   5,   8,   8,   5,   0, -10,
     -5,   0,   8,  10,  10,   8,   0,  -5,
     -5,   0,   8,  10,  10,   8,   0,  -5,
    -10,   0,   5,   8,   8,   5,   0, -10,
    -10,   0,   0,   0,   0,   0,   0, -10,
    -20, -10, -10,  -5,  -5, -10, -10, -20
  ];

  var MG_PST_KING = [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
     20,  20,   0,   0,   0,   0,  20,  20,
     20,  30,  10,   0,   0,  10,  30,  20
  ];

  var EG_PST_KING = [
    -50, -30, -20, -15, -15, -20, -30, -50,
    -30, -10,   5,  10,  10,   5, -10, -30,
    -20,   5,  20,  30,  30,  20,   5, -20,
    -15,  10,  30,  40,  40,  30,  10, -15,
    -15,  10,  30,  40,  40,  30,  10, -15,
    -20,   5,  20,  30,  30,  20,   5, -20,
    -30, -10,   5,  10,  10,   5, -10, -30,
    -50, -30, -20, -15, -15, -20, -30, -50
  ];

  var MG_PSTS = [null, MG_PST_PAWN, MG_PST_KNIGHT, MG_PST_BISHOP, MG_PST_ROOK, MG_PST_QUEEN, MG_PST_KING];
  var EG_PSTS = [null, EG_PST_PAWN, EG_PST_KNIGHT, EG_PST_BISHOP, EG_PST_ROOK, EG_PST_QUEEN, EG_PST_KING];

  var PASSED_PAWN_EG = [0, 10, 18, 30, 52, 82, 130, 0];
  var PASSED_PAWN_MG = [0, 5, 9, 15, 26, 42, 65, 0];

  // Center distance for mop-up endgame evaluation
  var CENTER_MANHATTAN = new Int8Array(64);
  (function initEvalHelpers() {
    var sq, r, c, dr, dc;
    for (sq = 0; sq < 64; sq++) {
      r = sq >> 3;
      c = sq & 7;
      dr = r < 4 ? (3 - r) : (r - 4);
      dc = c < 4 ? (3 - c) : (c - 4);
      CENTER_MANHATTAN[sq] = dr + dc;
    }
  })();

  // Transposition Table (fixed-size typed arrays, 65536 entries)
  var TT_SIZE = 65536;
  var TT_MASK = TT_SIZE - 1;
  var TT_EMPTY = 0;
  var TT_EXACT = 1;
  var TT_LOWER = 2;
  var TT_UPPER = 3;

  var ttKeyLo = new Uint32Array(TT_SIZE);
  var ttKeyHi = new Uint32Array(TT_SIZE);
  var ttMove = new Int32Array(TT_SIZE);
  var ttScore = new Int16Array(TT_SIZE);
  var ttDepth = new Int8Array(TT_SIZE);
  var ttFlag = new Uint8Array(TT_SIZE);
  var ttAge = new Uint8Array(TT_SIZE);
  var currentTtAge = 1;

  // Search working buffers (preallocated, zero GC)
  var moveBuf = new Int32Array(MAX_PLY * MAX_MOVES);
  var scoreBuf = new Int32Array(MAX_PLY * MAX_MOVES);
  var killers = new Int32Array(MAX_PLY * 2);
  var historyTable = new Int32Array(12 * 64);

  // Path Zobrist stack for repetition detection
  var pathLo = new Uint32Array(1024);
  var pathHi = new Uint32Array(1024);
  var rootPathIdx = 0;

  // Eval scratch buffers (reused on every eval call)
  var wPawnCountFile = new Int8Array(8);
  var bPawnCountFile = new Int8Array(8);
  var wPawnMaxRowFile = new Int8Array(8); // largest row (closest to rank 1)
  var bPawnMinRowFile = new Int8Array(8); // smallest row (closest to rank 8)

  // Compact Opening Book built from clean SAN sequences at module init
  var OPENING_BOOK = {};

  function fenBookKey(fen) {
    var parts = fen.split(' ');
    return parts[0] + ' ' + parts[1] + ' ' + parts[2] + ' ' + parts[3];
  }

  function fenBookKeyNoEp(fen) {
    var parts = fen.split(' ');
    return parts[0] + ' ' + parts[1] + ' ' + parts[2] + ' -';
  }

  (function initOpeningBook() {
    var e = new Engine();
    function addLine(prefixSans, candidates) {
      e.reset();
      var i, rec, key, keyNoEp, list;
      for (i = 0; i < prefixSans.length; i++) {
        rec = e.makeMove(prefixSans[i]);
        if (!rec) return;
      }
      key = fenBookKey(e.toFen());
      keyNoEp = fenBookKeyNoEp(e.toFen());
      list = OPENING_BOOK[key] || (OPENING_BOOK[key] = []);
      for (i = 0; i < candidates.length; i++) {
        var cand = candidates[i];
        var m = e.makeMove(cand[0]);
        if (m) {
          list.push({ from: m.from, to: m.to, promo: m.promo, w: cand[1] });
          e.undoMove();
        }
      }
      if (keyNoEp !== key && !OPENING_BOOK[keyNoEp]) {
        OPENING_BOOK[keyNoEp] = list;
      }
    }

    // Move 1 White
    addLine([], [['e4', 38], ['d4', 36], ['c4', 14], ['Nf3', 12]]);
    // After 1. e4
    addLine(['e4'], [['c5', 34], ['e5', 34], ['e6', 16], ['c6', 16]]);
    // Open Game (1. e4 e5)
    addLine(['e4', 'e5'], [['Nf3', 80], ['Bc4', 12], ['Nc3', 8]]);
    addLine(['e4', 'e5', 'Nf3'], [['Nc6', 75], ['Nf6', 25]]);
    // Ruy Lopez & Italian
    addLine(['e4', 'e5', 'Nf3', 'Nc6'], [['Bb5', 52], ['Bc4', 40], ['d4', 8]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], [['a6', 58], ['Nf6', 30], ['Bc5', 12]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], [['Ba4', 85], ['Bxc6', 15]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'], [['Nf6', 80], ['d6', 20]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6'], [['O-O', 85], ['d3', 15]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'], [['Be7', 70], ['b5', 30]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], [['Bc5', 55], ['Nf6', 45]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], [['c3', 45], ['d3', 30], ['O-O', 25]]);
    addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'], [['d3', 50], ['Ng5', 30], ['d4', 20]]);
    // Petroff
    addLine(['e4', 'e5', 'Nf3', 'Nf6'], [['Nxe5', 65], ['d4', 35]]);
    addLine(['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5'], [['d6', 100]]);
    addLine(['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6'], [['Nf3', 100]]);
    // Sicilian
    addLine(['e4', 'c5'], [['Nf3', 78], ['c3', 12], ['Nc3', 10]]);
    addLine(['e4', 'c5', 'Nf3'], [['d6', 45], ['Nc6', 35], ['e6', 20]]);
    addLine(['e4', 'c5', 'Nf3', 'd6'], [['d4', 85], ['Bb5+', 15]]);
    addLine(['e4', 'c5', 'Nf3', 'd6', 'd4'], [['cxd4', 100]]);
    addLine(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4'], [['Nxd4', 95], ['Qxd4', 5]]);
    addLine(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'], [['Nf6', 100]]);
    addLine(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6'], [['Nc3', 100]]);
    addLine(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3'], [['a6', 50], ['Nc6', 30], ['e6', 20]]);
    addLine(['e4', 'c5', 'Nf3', 'Nc6'], [['d4', 80], ['Bb5', 20]]);
    // French
    addLine(['e4', 'e6'], [['d4', 90], ['d3', 10]]);
    addLine(['e4', 'e6', 'd4'], [['d5', 100]]);
    addLine(['e4', 'e6', 'd4', 'd5'], [['Nc3', 45], ['Nd2', 30], ['e5', 25]]);
    addLine(['e4', 'e6', 'd4', 'd5', 'Nc3'], [['Nf6', 55], ['Bb4', 45]]);
    // Caro-Kann
    addLine(['e4', 'c6'], [['d4', 85], ['Nc3', 15]]);
    addLine(['e4', 'c6', 'd4'], [['d5', 100]]);
    addLine(['e4', 'c6', 'd4', 'd5'], [['Nc3', 45], ['e5', 35], ['exd5', 20]]);
    // Queen's Pawn (1. d4)
    addLine(['d4'], [['d5', 48], ['Nf6', 44], ['e6', 8]]);
    addLine(['d4', 'd5'], [['c4', 65], ['Bf4', 25], ['Nf3', 10]]);
    addLine(['d4', 'd5', 'c4'], [['e6', 45], ['c6', 40], ['dxc4', 15]]);
    addLine(['d4', 'd5', 'c4', 'e6'], [['Nc3', 65], ['Nf3', 35]]);
    addLine(['d4', 'd5', 'c4', 'e6', 'Nc3'], [['Nf6', 75], ['Be7', 25]]);
    addLine(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'], [['Bg5', 55], ['Nf3', 45]]);
    addLine(['d4', 'd5', 'c4', 'c6'], [['Nf3', 55], ['Nc3', 45]]);
    addLine(['d4', 'd5', 'c4', 'c6', 'Nf3'], [['Nf6', 100]]);
    // London System
    addLine(['d4', 'd5', 'Bf4'], [['Nf6', 50], ['c5', 30], ['e6', 20]]);
    addLine(['d4', 'Nf6', 'Bf4'], [['d5', 45], ['g6', 35], ['e6', 20]]);
    // Indian Defenses (1. d4 Nf6)
    addLine(['d4', 'Nf6'], [['c4', 75], ['Bf4', 15], ['Nf3', 10]]);
    addLine(['d4', 'Nf6', 'c4'], [['e6', 45], ['g6', 45], ['c5', 10]]);
    addLine(['d4', 'Nf6', 'c4', 'g6'], [['Nc3', 85], ['Nf3', 15]]);
    addLine(['d4', 'Nf6', 'c4', 'g6', 'Nc3'], [['Bg7', 85], ['d5', 15]]);
    addLine(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'], [['e4', 70], ['Nf3', 30]]);
    addLine(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4'], [['d6', 100]]);
    addLine(['d4', 'Nf6', 'c4', 'e6'], [['Nc3', 55], ['Nf3', 45]]);
    addLine(['d4', 'Nf6', 'c4', 'e6', 'Nc3'], [['Bb4', 80], ['d5', 20]]);
    // English (1. c4)
    addLine(['c4'], [['e5', 40], ['Nf6', 35], ['c5', 25]]);
    addLine(['c4', 'e5'], [['Nc3', 70], ['g3', 30]]);
    addLine(['c4', 'Nf6'], [['Nc3', 70], ['g3', 30]]);
  })();

  function evaluatePosition(engine) {
    var board = engine.board;
    var mgScore = 0;
    var egScore = 0;
    var phase = 0;
    var wb = 0;
    var bb = 0;
    var sq, p, absP, r, c, pstSq;
    var wMatTotal = 0;
    var bMatTotal = 0;

    for (c = 0; c < 8; c++) {
      wPawnCountFile[c] = 0;
      bPawnCountFile[c] = 0;
      wPawnMaxRowFile[c] = -1;
      bPawnMinRowFile[c] = 8;
    }

    for (sq = 0; sq < 64; sq++) {
      p = board[sq];
      if (p === 0) continue;
      absP = p > 0 ? p : -p;
      r = sq >> 3;
      c = sq & 7;

      if (p > 0) {
        pstSq = sq;
        mgScore += MG_VAL[absP] + MG_PSTS[absP][pstSq];
        egScore += EG_VAL[absP] + EG_PSTS[absP][pstSq];
        wMatTotal += MG_VAL[absP];
        if (absP === BISHOP) wb++;
        else if (absP === PAWN) {
          wPawnCountFile[c]++;
          if (r > wPawnMaxRowFile[c]) wPawnMaxRowFile[c] = r;
        }
      } else {
        pstSq = sq ^ 56;
        mgScore -= MG_VAL[absP] + MG_PSTS[absP][pstSq];
        egScore -= EG_VAL[absP] + EG_PSTS[absP][pstSq];
        bMatTotal += MG_VAL[absP];
        if (absP === BISHOP) bb++;
        else if (absP === PAWN) {
          bPawnCountFile[c]++;
          if (r < bPawnMinRowFile[c]) bPawnMinRowFile[c] = r;
        }
      }
      phase += PHASE_WEIGHTS[absP];
    }

    // Bishop pair
    if (wb >= 2) {
      mgScore += 30;
      egScore += 45;
    }
    if (bb >= 2) {
      mgScore -= 30;
      egScore -= 45;
    }

    // Pawn structure (doubled, isolated, passed) & Rook files/7th rank
    for (c = 0; c < 8; c++) {
      if (wPawnCountFile[c] > 1) {
        mgScore -= 12 * (wPawnCountFile[c] - 1);
        egScore -= 18 * (wPawnCountFile[c] - 1);
      }
      if (bPawnCountFile[c] > 1) {
        mgScore += 12 * (bPawnCountFile[c] - 1);
        egScore += 18 * (bPawnCountFile[c] - 1);
      }

      if (wPawnCountFile[c] > 0) {
        var wIso = (c === 0 || wPawnCountFile[c - 1] === 0) && (c === 7 || wPawnCountFile[c + 1] === 0);
        if (wIso) {
          mgScore -= 14 * wPawnCountFile[c];
          egScore -= 18 * wPawnCountFile[c];
        }
      }
      if (bPawnCountFile[c] > 0) {
        var bIso = (c === 0 || bPawnCountFile[c - 1] === 0) && (c === 7 || bPawnCountFile[c + 1] === 0);
        if (bIso) {
          mgScore += 14 * bPawnCountFile[c];
          egScore += 18 * bPawnCountFile[c];
        }
      }
    }

    // Passed pawns & rook file/7th rank & minor mobility proxy
    for (sq = 0; sq < 64; sq++) {
      p = board[sq];
      if (p === 0) continue;
      absP = p > 0 ? p : -p;
      r = sq >> 3;
      c = sq & 7;

      if (p === PAWN) {
        var wPassed = (bPawnMinRowFile[c] >= r) &&
          (c === 0 || bPawnMinRowFile[c - 1] >= r) &&
          (c === 7 || bPawnMinRowFile[c + 1] >= r);
        if (wPassed) {
          var wAdv = 7 - r;
          mgScore += PASSED_PAWN_MG[wAdv];
          egScore += PASSED_PAWN_EG[wAdv];
        }
      } else if (p === -PAWN) {
        var bPassed = (wPawnMaxRowFile[c] <= r) &&
          (c === 0 || wPawnMaxRowFile[c - 1] <= r) &&
          (c === 7 || wPawnMaxRowFile[c + 1] <= r);
        if (bPassed) {
          mgScore -= PASSED_PAWN_MG[r];
          egScore -= PASSED_PAWN_EG[r];
        }
      } else if (p === ROOK) {
        if (wPawnCountFile[c] === 0) {
          if (bPawnCountFile[c] === 0) {
            mgScore += 22;
            egScore += 15;
          } else {
            mgScore += 12;
            egScore += 8;
          }
        }
        if (r === 1) {
          mgScore += 20;
          egScore += 30;
        }
      } else if (p === -ROOK) {
        if (bPawnCountFile[c] === 0) {
          if (wPawnCountFile[c] === 0) {
            mgScore -= 22;
            egScore -= 15;
          } else {
            mgScore -= 12;
            egScore -= 8;
          }
        }
        if (r === 6) {
          mgScore -= 20;
          egScore -= 30;
        }
      }
    }

    // Midgame King Pawn Shield & Open file penalty near King
    var wk = engine.wKingSq;
    var wkR = wk >> 3;
    var wkC = wk & 7;
    if (wkR >= 6) {
      var shieldR = wkR - 1;
      for (c = (wkC > 0 ? wkC - 1 : 0); c <= (wkC < 7 ? wkC + 1 : 7); c++) {
        if (board[(shieldR << 3) | c] === PAWN) {
          mgScore += 12;
        } else if (wkR === 7 && board[((wkR - 2) << 3) | c] === PAWN) {
          mgScore += 6;
        } else if (wPawnCountFile[c] === 0) {
          mgScore -= 16;
        }
      }
    }

    var bk = engine.bKingSq;
    var bkR = bk >> 3;
    var bkC = bk & 7;
    if (bkR <= 1) {
      var bShieldR = bkR + 1;
      for (c = (bkC > 0 ? bkC - 1 : 0); c <= (bkC < 7 ? bkC + 1 : 7); c++) {
        if (board[(bShieldR << 3) | c] === -PAWN) {
          mgScore -= 12;
        } else if (bkR === 0 && board[((bkR + 2) << 3) | c] === -PAWN) {
          mgScore -= 6;
        } else if (bPawnCountFile[c] === 0) {
          mgScore += 16;
        }
      }
    }

    // Endgame mop-up bonus when clearly ahead with low phase
    if (phase <= 6) {
      var kDist = Math.abs((wk >> 3) - (bk >> 3)) + Math.abs((wk & 7) - (bk & 7));
      if (wMatTotal - bMatTotal >= 300) {
        egScore += CENTER_MANHATTAN[bk] * 12 + (14 - kDist) * 5;
      } else if (bMatTotal - wMatTotal >= 300) {
        egScore -= CENTER_MANHATTAN[wk] * 12 + (14 - kDist) * 5;
      }
    }

    if (phase > MAX_PHASE) phase = MAX_PHASE;
    var egWeight = MAX_PHASE - phase;
    return ((mgScore * phase + egScore * egWeight) / MAX_PHASE) | 0;
  }

  function hasNonPawnMaterial(engine, color) {
    var board = engine.board;
    var sq, p, absP;
    for (sq = 0; sq < 64; sq++) {
      p = board[sq];
      if (p === 0 || (p > 0 ? WHITE : BLACK) !== color) continue;
      absP = p > 0 ? p : -p;
      if (absP >= KNIGHT && absP <= QUEEN) {
        return true;
      }
    }
    return false;
  }

  function cloneEngineForSearch(src) {
    var dst = new Engine();
    var i;
    for (i = 0; i < 64; i++) {
      dst.board[i] = src.board[i];
    }
    dst.turnColor = src.turnColor;
    dst.castling = src.castling;
    dst.epSquare = src.epSquare;
    dst.halfmoveClock = src.halfmoveClock;
    dst.fullmoveNumber = src.fullmoveNumber;
    dst.wKingSq = src.wKingSq;
    dst.bKingSq = src.bKingSq;
    dst.zobristLo = src.zobristLo;
    dst.zobristHi = src.zobristHi;
    return dst;
  }

  function pickBestMoveIndex(start, end, current) {
    var bestIdx = current;
    var bestScore = scoreBuf[current];
    var i;
    for (i = current + 1; i < end; i++) {
      if (scoreBuf[i] > bestScore) {
        bestScore = scoreBuf[i];
        bestIdx = i;
      }
    }
    if (bestIdx !== current) {
      var tmpM = moveBuf[current];
      moveBuf[current] = moveBuf[bestIdx];
      moveBuf[bestIdx] = tmpM;
      var tmpS = scoreBuf[current];
      scoreBuf[current] = scoreBuf[bestIdx];
      scoreBuf[bestIdx] = tmpS;
    }
  }

  function scoreMoves(engine, start, end, ply, ttBestMove) {
    var turn = engine.turnColor;
    var k1 = killers[ply * 2];
    var k2 = killers[ply * 2 + 1];
    var i, packed, from, to, absP, absCap, promo, pIdx, s;

    for (i = start; i < end; i++) {
      packed = moveBuf[i];
      if (packed === ttBestMove) {
        scoreBuf[i] = 10000000;
        continue;
      }
      from = packed & 63;
      to = (packed >> 6) & 63;
      absP = (packed >> 12) & 7;
      absCap = (packed >> 15) & 7;
      promo = (packed >> 18) & 7;

      if (absCap !== 0) {
        s = 1000000 + VICTIM_SCORE[absCap] * 16 - ATTACKER_SCORE[absP];
        if (promo === QUEEN) s += 800000;
      } else if (promo !== 0) {
        s = (promo === QUEEN) ? 950000 : (850000 + promo);
      } else if (packed === k1) {
        s = 900000;
      } else if (packed === k2) {
        s = 800000;
      } else {
        pIdx = (turn === WHITE) ? (absP - 1) : (5 + absP);
        var fromPst = (turn === WHITE) ? from : (from ^ 56);
        var toPst = (turn === WHITE) ? to : (to ^ 56);
        s = historyTable[pIdx * 64 + to] + (MG_PSTS[absP][toPst] - MG_PSTS[absP][fromPst]);
      }
      scoreBuf[i] = s;
    }
  }

  function scoreQMoves(start, end) {
    var i, packed, absP, absCap, promo, s;
    for (i = start; i < end; i++) {
      packed = moveBuf[i];
      absP = (packed >> 12) & 7;
      absCap = (packed >> 15) & 7;
      promo = (packed >> 18) & 7;
      s = VICTIM_SCORE[absCap] * 16 - ATTACKER_SCORE[absP];
      if (promo === QUEEN) s += 9000;
      scoreBuf[i] = s;
    }
  }

  function findBestMove(engineOrFen, opts) {
    var tStart = Date.now();
    var sourceEngine;
    if (typeof engineOrFen === 'string') {
      sourceEngine = new Engine(engineOrFen);
    } else if (engineOrFen && engineOrFen.board) {
      sourceEngine = engineOrFen;
    } else {
      sourceEngine = new Engine();
    }

    var options = opts || {};
    var diffKey = options.difficulty || 'casual';
    var diff = DIFFICULTIES[diffKey] || DIFFICULTIES.casual;
    var maxDepth = options.maxDepth !== undefined ? options.maxDepth : diff.maxDepth;
    var timeLimitMs = options.timeLimitMs !== undefined ? options.timeLimitMs :
      (options.timeMs !== undefined ? options.timeMs : diff.timeMs);
    var randomness = options.randomness !== undefined ? options.randomness : diff.randomness;
    var useBook = options.useBook !== false;

    var legalRoot = sourceEngine.generateLegalMoves({ withSan: true });
    if (legalRoot.length === 0) {
      return {
        move: null,
        score: 0,
        depth: 0,
        nodes: 0,
        timeMs: Date.now() - tStart,
        book: false
      };
    }

    // Check Opening Book
    if (useBook) {
      var bookPlyOk = true;
      if (diff.id === 'beginner' && sourceEngine.fullmoveNumber > 2) bookPlyOk = false;
      else if (diff.id === 'casual' && sourceEngine.fullmoveNumber > 4) bookPlyOk = false;

      if (bookPlyOk) {
        var curFen = sourceEngine.toFen();
        var bookEntries = OPENING_BOOK[fenBookKey(curFen)] || OPENING_BOOK[fenBookKeyNoEp(curFen)];
        if (bookEntries && bookEntries.length > 0) {
          var validEntries = [];
          var totalW = 0;
          var bi, ri, be, lm;
          for (bi = 0; bi < bookEntries.length; bi++) {
            be = bookEntries[bi];
            for (ri = 0; ri < legalRoot.length; ri++) {
              lm = legalRoot[ri];
              if (lm.from === be.from && lm.to === be.to && lm.promo === be.promo) {
                validEntries.push({ legal: lm, w: be.w });
                totalW += be.w;
                break;
              }
            }
          }
          if (validEntries.length > 0) {
            var rVal = Math.random() * totalW;
            var acc = 0;
            var chosenBook = validEntries[0].legal;
            for (bi = 0; bi < validEntries.length; bi++) {
              acc += validEntries[bi].w;
              if (rVal <= acc) {
                chosenBook = validEntries[bi].legal;
                break;
              }
            }
            return {
              move: { from: chosenBook.from, to: chosenBook.to, promo: chosenBook.promo, san: chosenBook.san },
              score: 0,
              depth: 0,
              nodes: 0,
              timeMs: Date.now() - tStart,
              book: true
            };
          }
        }
      }
    }

    // Single legal move: return quickly
    if (legalRoot.length === 1) {
      var only = legalRoot[0];
      var singleEval = evaluatePosition(sourceEngine) * sourceEngine.turnColor;
      return {
        move: { from: only.from, to: only.to, promo: only.promo, san: only.san },
        score: singleEval,
        depth: 1,
        nodes: 1,
        timeMs: Date.now() - tStart,
        book: false
      };
    }

    // Prepare search state
    var eng = cloneEngineForSearch(sourceEngine);
    currentTtAge = (currentTtAge + 1) & 255;
    if (currentTtAge === 0) currentTtAge = 1;

    var i;
    for (i = 0; i < killers.length; i++) killers[i] = 0;
    for (i = 0; i < historyTable.length; i++) {
      historyTable[i] = historyTable[i] >> 2; // age history
    }

    var hashes = sourceEngine.getPositionHashes();
    var hLen = hashes.length;
    if (hLen > 900) hLen = 900;
    for (i = 0; i < hLen; i++) {
      var parts = hashes[hashes.length - hLen + i].split(':');
      pathLo[i] = parseInt(parts[0], 10) >>> 0;
      pathHi[i] = parseInt(parts[1], 10) >>> 0;
    }
    if (hLen === 0) {
      pathLo[0] = eng.zobristLo;
      pathHi[0] = eng.zobristHi;
      hLen = 1;
    }
    rootPathIdx = hLen - 1;

    var nodes = 0;
    var timeUp = false;
    var allowTimeout = false;

    function checkTime() {
      if (allowTimeout && (Date.now() - tStart) >= timeLimitMs) {
        timeUp = true;
      }
    }

    function isRepetition(ply) {
      var pathIdx = rootPathIdx + ply;
      var minIdx = pathIdx - eng.halfmoveClock;
      if (minIdx < 0) minIdx = 0;
      var lo = eng.zobristLo;
      var hi = eng.zobristHi;
      var matches = 0;
      var idx;
      for (idx = pathIdx - 2; idx >= minIdx; idx -= 2) {
        if (pathLo[idx] === lo && pathHi[idx] === hi) {
          if (idx >= rootPathIdx) {
            return true;
          }
          matches++;
          if (matches >= 2) {
            return true;
          }
        }
      }
      return false;
    }

    function qsearch(alpha, beta, ply) {
      nodes++;
      if ((nodes & 1023) === 0) {
        checkTime();
        if (timeUp) return 0;
      }
      if (ply >= MAX_PLY - 1) {
        return evaluatePosition(eng) * eng.turnColor;
      }

      var inChk = eng.isInCheck();
      var standPat = 0;
      if (!inChk) {
        standPat = evaluatePosition(eng) * eng.turnColor;
        if (standPat >= beta) {
          return beta;
        }
        if (standPat > alpha) {
          alpha = standPat;
        }
      }

      var base = ply * MAX_MOVES;
      var end = eng._generatePseudoPacked(moveBuf, base, !inChk);
      if (!inChk) {
        scoreQMoves(base, end);
      } else {
        scoreMoves(eng, base, end, ply, 0);
      }

      var turn = eng.turnColor;
      var legalCount = 0;
      var qi, packed, from, to, absCap, promo, flags, st, kSq, oppAttack, score;

      for (qi = base; qi < end; qi++) {
        pickBestMoveIndex(base, end, qi);
        packed = moveBuf[qi];
        from = packed & 63;
        to = (packed >> 6) & 63;
        absCap = (packed >> 15) & 7;
        promo = (packed >> 18) & 7;
        flags = (packed >> 21) & 31;

        // Skip underpromotions in qsearch
        if (promo !== 0 && promo !== QUEEN) {
          continue;
        }

        // Delta pruning when not in check
        if (!inChk && promo === 0 && standPat + MG_VAL[absCap] + 200 <= alpha) {
          continue;
        }

        st = eng._makeMoveFast(from, to, promo, flags);
        kSq = (turn === WHITE) ? eng.wKingSq : eng.bKingSq;
        oppAttack = eng.isSquareAttacked(kSq, -turn);
        if (oppAttack) {
          eng._unmakeMoveFast(st);
          continue;
        }
        legalCount++;

        score = -qsearch(-beta, -alpha, ply + 1);
        eng._unmakeMoveFast(st);
        if (timeUp) return 0;

        if (score >= beta) {
          return beta;
        }
        if (score > alpha) {
          alpha = score;
        }
      }

      if (inChk && legalCount === 0) {
        return -MATE_SCORE + ply;
      }
      return alpha;
    }

    function negamax(depth, alpha, beta, ply, canNull) {
      nodes++;
      if ((nodes & 1023) === 0) {
        checkTime();
        if (timeUp) return 0;
      }

      if (ply > 0) {
        if (isRepetition(ply)) {
          return 0;
        }
        if (ply >= MAX_PLY - 1) {
          return evaluatePosition(eng) * eng.turnColor;
        }
      }

      var inChk = eng.isInCheck();
      if (eng.halfmoveClock >= 100 && ply > 0 && !inChk) {
        return 0;
      }

      // Check extension
      if (inChk && depth < MAX_PLY - 4 && ply < 32) {
        depth++;
      }

      if (depth <= 0) {
        return qsearch(alpha, beta, ply);
      }

      var isPv = (beta - alpha) > 1;
      var origAlpha = alpha;

      // Probe TT
      var lo = eng.zobristLo;
      var hi = eng.zobristHi;
      var ttIdx = lo & TT_MASK;
      var ttBestMove = 0;

      if (ttFlag[ttIdx] !== TT_EMPTY && ttKeyLo[ttIdx] === lo && ttKeyHi[ttIdx] === hi) {
        ttBestMove = ttMove[ttIdx];
        if (!isPv && ply > 0 && ttDepth[ttIdx] >= depth) {
          var tScore = ttScore[ttIdx];
          if (tScore > MATE_THRESHOLD) tScore -= ply;
          else if (tScore < -MATE_THRESHOLD) tScore += ply;

          var flag = ttFlag[ttIdx];
          if (flag === TT_EXACT) return tScore;
          if (flag === TT_LOWER && tScore >= beta) return tScore;
          if (flag === TT_UPPER && tScore <= alpha) return tScore;
        }
      }

      // Null-Move Pruning
      if (canNull && !isPv && !inChk && depth >= 3 && hasNonPawnMaterial(eng, eng.turnColor)) {
        var savedEp = eng.epSquare;
        var savedLo = eng.zobristLo;
        var savedHi = eng.zobristHi;
        var nLo = savedLo;
        var nHi = savedHi;

        if (savedEp !== -1) {
          nLo = (nLo ^ Engine._Z_EP_LO[savedEp & 7]) >>> 0;
          nHi = (nHi ^ Engine._Z_EP_HI[savedEp & 7]) >>> 0;
          eng.epSquare = -1;
        }
        eng.turnColor = -eng.turnColor;
        nLo = (nLo ^ Engine._Z_TURN_LO) >>> 0;
        nHi = (nHi ^ Engine._Z_TURN_HI) >>> 0;
        eng.zobristLo = nLo;
        eng.zobristHi = nHi;

        pathLo[rootPathIdx + ply + 1] = nLo;
        pathHi[rootPathIdx + ply + 1] = nHi;

        var R = depth >= 6 ? 3 : 2;
        var nullScore = -negamax(depth - 1 - R, -beta, -beta + 1, ply + 1, false);

        eng.turnColor = -eng.turnColor;
        eng.epSquare = savedEp;
        eng.zobristLo = savedLo;
        eng.zobristHi = savedHi;

        if (timeUp) return 0;
        if (nullScore >= beta) {
          return beta;
        }
      }

      var base = ply * MAX_MOVES;
      var end = eng._generatePseudoPacked(moveBuf, base, false);
      scoreMoves(eng, base, end, ply, ttBestMove);

      var turn = eng.turnColor;
      var legalCount = 0;
      var bestScore = -INF;
      var bestMovePacked = 0;
      var mIdx, packed, from, to, absP, absCap, promo, flags, st, kSq, oppAttack, score;

      for (mIdx = base; mIdx < end; mIdx++) {
        pickBestMoveIndex(base, end, mIdx);
        packed = moveBuf[mIdx];
        from = packed & 63;
        to = (packed >> 6) & 63;
        absP = (packed >> 12) & 7;
        absCap = (packed >> 15) & 7;
        promo = (packed >> 18) & 7;
        flags = (packed >> 21) & 31;

        st = eng._makeMoveFast(from, to, promo, flags);
        kSq = (turn === WHITE) ? eng.wKingSq : eng.bKingSq;
        oppAttack = eng.isSquareAttacked(kSq, -turn);
        if (oppAttack) {
          eng._unmakeMoveFast(st);
          continue;
        }

        pathLo[rootPathIdx + ply + 1] = eng.zobristLo;
        pathHi[rootPathIdx + ply + 1] = eng.zobristHi;
        legalCount++;

        var isQuiet = (absCap === 0 && promo === 0);

        if (legalCount === 1) {
          score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
        } else {
          // LMR on late quiet moves
          var reduction = 0;
          if (depth >= 3 && legalCount >= 4 && isQuiet && !inChk && !eng.isInCheck()) {
            reduction = (depth >= 5 && legalCount >= 8) ? 2 : 1;
          }
          score = -negamax(depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true);
          if (!timeUp && reduction > 0 && score > alpha) {
            score = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
          }
          if (!timeUp && score > alpha && score < beta) {
            score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
          }
        }

        eng._unmakeMoveFast(st);
        if (timeUp) return 0;

        if (score > bestScore) {
          bestScore = score;
          bestMovePacked = packed;
          if (score > alpha) {
            alpha = score;
            if (alpha >= beta) {
              if (isQuiet) {
                if (killers[ply * 2] !== packed) {
                  killers[ply * 2 + 1] = killers[ply * 2];
                  killers[ply * 2] = packed;
                }
                var hIdx = ((turn === WHITE) ? (absP - 1) : (5 + absP)) * 64 + to;
                historyTable[hIdx] += depth * depth;
                if (historyTable[hIdx] > 400000) {
                  historyTable[hIdx] = 400000;
                }
              }
              break;
            }
          }
        }
      }

      if (legalCount === 0) {
        return inChk ? (-MATE_SCORE + ply) : 0;
      }

      // Store in TT
      if (ttFlag[ttIdx] === TT_EMPTY || ttAge[ttIdx] !== currentTtAge || ttDepth[ttIdx] <= depth) {
        var storeScore = bestScore;
        if (storeScore > MATE_THRESHOLD) storeScore += ply;
        else if (storeScore < -MATE_THRESHOLD) storeScore -= ply;

        ttKeyLo[ttIdx] = lo;
        ttKeyHi[ttIdx] = hi;
        ttMove[ttIdx] = bestMovePacked;
        ttScore[ttIdx] = storeScore;
        ttDepth[ttIdx] = depth;
        ttAge[ttIdx] = currentTtAge;
        if (bestScore <= origAlpha) {
          ttFlag[ttIdx] = TT_UPPER;
        } else if (bestScore >= beta) {
          ttFlag[ttIdx] = TT_LOWER;
        } else {
          ttFlag[ttIdx] = TT_EXACT;
        }
      }

      return bestScore;
    }

    // Root move list with packed codes
    var rootPacked = new Int32Array(legalRoot.length);
    var rootScores = new Int32Array(legalRoot.length);
    for (i = 0; i < legalRoot.length; i++) {
      var rm = legalRoot[i];
      var absP = rm.piece > 0 ? rm.piece : -rm.piece;
      var absC = rm.captured > 0 ? rm.captured : -rm.captured;
      rootPacked[i] = Engine._packMove(rm.from, rm.to, absP, absC, rm.promo, rm.flags);
    }

    var bestMoveIdx = 0;
    var bestRootScore = 0;
    var completedDepth = 0;
    var lastRootScores = new Int32Array(legalRoot.length);

    // Iterative Deepening
    var d;
    for (d = 1; d <= maxDepth; d++) {
      allowTimeout = (d > 1);
      var alpha = -INF;
      var beta = INF;
      var iterBestIdx = 0;
      var iterBestScore = -INF;

      // Order root moves by previous iteration's score (and TT best move first)
      var order = [];
      for (i = 0; i < legalRoot.length; i++) order.push(i);
      if (d > 1) {
        order.sort(function (a, b) {
          if (a === bestMoveIdx) return -1;
          if (b === bestMoveIdx) return 1;
          return lastRootScores[b] - lastRootScores[a];
        });
      } else {
        // Order captures/checks first at depth 1
        order.sort(function (a, b) {
          var ma = legalRoot[a];
          var mb = legalRoot[b];
          var ca = ma.captured !== 0 ? Math.abs(ma.captured) * 10 : 0;
          var cb = mb.captured !== 0 ? Math.abs(mb.captured) * 10 : 0;
          return cb - ca;
        });
      }

      var turn = eng.turnColor;
      var band = (randomness > 0) ? (randomness * 2) : 0;
      for (i = 0; i < order.length; i++) {
        var rIdx = order[i];
        var mObj = legalRoot[rIdx];
        var st = eng._makeMoveFast(mObj.from, mObj.to, mObj.promo, mObj.flags);
        pathLo[rootPathIdx + 1] = eng.zobristLo;
        pathHi[rootPathIdx + 1] = eng.zobristHi;

        var sc;
        if (i === 0) {
          sc = -negamax(d - 1, -beta, -alpha, 1, true);
        } else if (band > 0) {
          var thresh = alpha - band;
          if (thresh < -INF + 2) thresh = -INF + 2;
          sc = -negamax(d - 1, -alpha - 1, -thresh + 1, 1, true);
          if (!timeUp && sc > alpha) {
            sc = -negamax(d - 1, -beta, -alpha, 1, true);
          }
        } else {
          sc = -negamax(d - 1, -alpha - 1, -alpha, 1, true);
          if (!timeUp && sc > alpha) {
            sc = -negamax(d - 1, -beta, -alpha, 1, true);
          }
        }
        eng._unmakeMoveFast(st);

        if (timeUp) {
          break;
        }

        if (i === 0 || sc > alpha || band > 0) {
          rootScores[rIdx] = sc;
        } else {
          rootScores[rIdx] = (d > 1) ? lastRootScores[rIdx] : sc;
        }
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBestIdx = rIdx;
          if (sc > alpha) {
            alpha = sc;
          }
        }
      }

      if (timeUp) {
        break;
      }

      bestMoveIdx = iterBestIdx;
      bestRootScore = iterBestScore;
      completedDepth = d;
      for (i = 0; i < legalRoot.length; i++) {
        lastRootScores[i] = rootScores[i];
      }

      // Stop early if forced mate found
      if (bestRootScore >= MATE_SCORE - d || bestRootScore <= -MATE_SCORE + d) {
        break;
      }
      if ((Date.now() - tStart) >= (timeLimitMs * 0.65)) {
        break;
      }
    }

    // Controlled human-like variety when randomness > 0
    var chosenIdx = bestMoveIdx;
    if (randomness > 0 && bestRootScore < MATE_THRESHOLD && completedDepth >= 1) {
      var band = randomness * 2;
      var cands = [];
      var weights = [];
      var wSum = 0;
      for (i = 0; i < legalRoot.length; i++) {
        var rs = lastRootScores[i];
        if (rs >= bestRootScore - band && rs > -MATE_THRESHOLD) {
          var wt = Math.exp((rs - bestRootScore) / (randomness * 0.8));
          cands.push(i);
          weights.push(wt);
          wSum += wt;
        }
      }
      if (cands.length > 1 && wSum > 0) {
        var pick = Math.random() * wSum;
        var cur = 0;
        for (i = 0; i < cands.length; i++) {
          cur += weights[i];
          if (pick <= cur) {
            chosenIdx = cands[i];
            bestRootScore = lastRootScores[chosenIdx];
            break;
          }
        }
      }
    }

    var chosen = legalRoot[chosenIdx];
    return {
      move: {
        from: chosen.from,
        to: chosen.to,
        promo: chosen.promo,
        san: chosen.san
      },
      score: bestRootScore,
      depth: completedDepth,
      nodes: nodes,
      timeMs: Date.now() - tStart,
      book: false
    };
  }

  ShaeChess.AI = {
    DIFFICULTIES: DIFFICULTIES,
    findBestMove: findBestMove,
    evaluatePosition: evaluatePosition
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShaeChess;
  }
})(typeof self !== 'undefined' ? self : global);
