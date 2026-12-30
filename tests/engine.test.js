'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');

var ShaeChess = require('../js/engine.js');
require('../js/ai.js');
require('../js/worker.js');

var Engine = ShaeChess.Engine;
var AI = ShaeChess.AI;

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS: ' + name);
  } catch (err) {
    failed++;
    console.error('  FAIL: ' + name);
    console.error('   ', err && err.stack ? err.stack : err);
  }
}

console.log('Running ShaeChess Engine, AI & Worker Tests...\n');

// ---------------------------------------------------------------------------
// 1. Strict ES5 / iOS 12 Compatibility Checks
// ---------------------------------------------------------------------------
console.log('[ES5 Compatibility]');

test('All JS files parse cleanly and contain no ES2015+ syntax', function () {
  var files = ['js/engine.js', 'js/ai.js', 'js/worker.js'];
  var i;
  for (i = 0; i < files.length; i++) {
    var fullPath = path.join(__dirname, '..', files[i]);
    var src = fs.readFileSync(fullPath, 'utf8');
    // Strip single-line comments and string literals before token checks
    var stripped = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/'(?:\\.|[^'\\])*'/g, "''")
      .replace(/"(?:\\.|[^"\\])*"/g, '""');

    assert.strictEqual(/\blet\b/.test(stripped), false, files[i] + ' contains let');
    assert.strictEqual(/\bconst\b/.test(stripped), false, files[i] + ' contains const');
    assert.strictEqual(/=>/.test(stripped), false, files[i] + ' contains arrow function =>');
    assert.strictEqual(/\bclass\b/.test(stripped), false, files[i] + ' contains class');
    assert.strictEqual(/`/.test(src), false, files[i] + ' contains template literal backtick');
    assert.strictEqual(/\?\./.test(stripped), false, files[i] + ' contains optional chaining ?.');
    assert.strictEqual(/\?\?/.test(stripped), false, files[i] + ' contains nullish coalescing ??');
    assert.strictEqual(/\.\.\./.test(stripped), false, files[i] + ' contains spread/rest ...');
    assert.strictEqual(/Object\.assign/.test(stripped), false, files[i] + ' contains Object.assign');
    assert.strictEqual(/\bnew\s+(Map|Set|Promise)\b/.test(stripped), false, files[i] + ' contains Map/Set/Promise');
    assert.strictEqual(/\(\?<[=!]/.test(src), false, files[i] + ' contains regex lookbehind');
  }
});

test('Module exports and global ShaeChess attachment', function () {
  assert.strictEqual(typeof ShaeChess.Engine, 'function');
  assert.strictEqual(typeof ShaeChess.AI, 'object');
  assert.strictEqual(typeof ShaeChess.AI.findBestMove, 'function');
  assert.strictEqual(typeof ShaeChess.AI.evaluatePosition, 'function');
  assert.strictEqual(typeof ShaeChess.WorkerHandler, 'function');
  assert.strictEqual(global.ShaeChess, ShaeChess);
});

// ---------------------------------------------------------------------------
// 2. Perft Benchmarks
// ---------------------------------------------------------------------------
console.log('\n[Perft Benchmarks]');

test('Standard starting position Perft 1..4', function () {
  var eng = new Engine();
  assert.strictEqual(eng.perft(1), 20);
  assert.strictEqual(eng.perft(2), 400);
  assert.strictEqual(eng.perft(3), 8902);
  assert.strictEqual(eng.perft(4), 197281);
});

test('Kiwipete position Perft 1..3', function () {
  var eng = new Engine('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.strictEqual(eng.perft(1), 48);
  assert.strictEqual(eng.perft(2), 2039);
  assert.strictEqual(eng.perft(3), 97862);
});

test('Position 3 (en passant & pins) Perft 1..4', function () {
  var eng = new Engine('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.strictEqual(eng.perft(1), 14);
  assert.strictEqual(eng.perft(2), 191);
  assert.strictEqual(eng.perft(3), 2812);
  assert.strictEqual(eng.perft(4), 43238);
});

test('Position 4 (promotions & castling) Perft 1..3', function () {
  var eng = new Engine('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
  assert.strictEqual(eng.perft(1), 6);
  assert.strictEqual(eng.perft(2), 264);
  assert.strictEqual(eng.perft(3), 9467);
});

// ---------------------------------------------------------------------------
// 3. Static Helpers & Board API
// ---------------------------------------------------------------------------
console.log('\n[Static Helpers & Board API]');

test('sqToAlg / algToSq / pieceToChar / charToPiece', function () {
  assert.strictEqual(Engine.sqToAlg(0), 'a8');
  assert.strictEqual(Engine.sqToAlg(7), 'h8');
  assert.strictEqual(Engine.sqToAlg(56), 'a1');
  assert.strictEqual(Engine.sqToAlg(63), 'h1');
  assert.strictEqual(Engine.algToSq('e4'), 36);
  assert.strictEqual(Engine.algToSq('z9'), -1);
  assert.strictEqual(Engine.pieceToChar(Engine.QUEEN), 'Q');
  assert.strictEqual(Engine.pieceToChar(-Engine.KNIGHT), 'n');
  assert.strictEqual(Engine.charToPiece('K'), 6);
  assert.strictEqual(Engine.charToPiece('p'), -1);
});

test('getBoard returns copy and loadFen rejects invalid FENs', function () {
  var eng = new Engine();
  var b = eng.getBoard();
  b[0] = 0;
  assert.strictEqual(eng.getPiece(0), -Engine.ROOK);

  var bad1 = eng.loadFen('invalid fen');
  assert.strictEqual(bad1.ok, false);
  var bad2 = eng.loadFen('8/8/8/8/8/8/8/8 w - - 0 1'); // no kings
  assert.strictEqual(bad2.ok, false);
  var bad3 = eng.loadFen('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1'); // black king already in check while w to move
  assert.strictEqual(bad3.ok, false);
  // Original board preserved on failed loadFen
  assert.strictEqual(eng.toFen(), Engine.START_FEN);
});

// ---------------------------------------------------------------------------
// 4. En Passant & Castling Edge Cases
// ---------------------------------------------------------------------------
console.log('\n[En Passant & Castling]');

test('En passant capture removes enemy pawn and expires after 1 turn', function () {
  var eng = new Engine();
  eng.makeMove('e4');
  eng.makeMove('a6');
  eng.makeMove('e5');
  eng.makeMove('d5');
  var epSq = Engine.algToSq('d6');
  var moves = eng.generateLegalMoves({ from: Engine.algToSq('e5'), withSan: true });
  var foundEp = false;
  var i;
  for (i = 0; i < moves.length; i++) {
    if (moves[i].to === epSq && moves[i].flags === Engine.FLAG_EP) {
      foundEp = true;
      assert.strictEqual(moves[i].captured, -Engine.PAWN);
      assert.strictEqual(moves[i].san, 'exd6');
    }
  }
  assert.strictEqual(foundEp, true);

  // If white plays Nf3 instead, EP expires
  eng.makeMove('Nf3');
  eng.makeMove('a5');
  var movesAfter = eng.generateLegalMoves({ from: Engine.algToSq('e5') });
  for (i = 0; i < movesAfter.length; i++) {
    assert.notStrictEqual(movesAfter[i].flags, Engine.FLAG_EP);
  }
});

test('Horizontal pinned en passant is illegal', function () {
  // White King on a5, Black pawn on d5, White pawn on e5, Black Rook on h5
  var eng = new Engine('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1');
  var moves = eng.generateLegalMoves({ withSan: true });
  var i;
  for (i = 0; i < moves.length; i++) {
    assert.notStrictEqual(moves[i].san, 'exd6', 'Horizontally pinned ep must be illegal');
  }
});

test('Castling rights revocation and check restrictions', function () {
  // Rook captured on h1 revokes White kingside castling
  var eng = new Engine('4k3/8/8/8/8/8/6b1/R3K2R b KQ - 0 1');
  var cap = eng.makeMove('Bxh1');
  assert.ok(cap !== null);
  assert.strictEqual(eng.toFen().split(' ')[2], 'Q');

  // Cannot castle out of check
  var inCheckEng = new Engine('4k3/8/8/8/4r3/8/8/R3K2R w KQ - 0 1');
  var moves = inCheckEng.generateLegalMoves({ withSan: true });
  var i;
  for (i = 0; i < moves.length; i++) {
    assert.notStrictEqual(moves[i].san, 'O-O');
    assert.notStrictEqual(moves[i].san, 'O-O-O');
  }

  // Cannot castle through check (f1 attacked by bishop on c4)
  var throughCheck = new Engine('4k3/8/8/8/2b5/8/8/R3K2R w KQ - 0 1');
  moves = throughCheck.generateLegalMoves({ withSan: true });
  var hasOO = false;
  var hasOOO = false;
  for (i = 0; i < moves.length; i++) {
    if (moves[i].san === 'O-O') hasOO = true;
    if (moves[i].san === 'O-O-O') hasOOO = true;
  }
  assert.strictEqual(hasOO, false, 'Cannot castle kingside through f1 check');
  assert.strictEqual(hasOOO, true, 'Queenside castling should still be legal');

  // Queenside castling IS legal when b1 is attacked (only e1,d1,c1 must not be attacked)
  var b1Attacked = new Engine('4k3/8/8/8/8/8/1r6/R3K3 w Q - 0 1');
  // Rook on b2 attacks b1, NOT c1/d1/e1
  moves = b1Attacked.generateLegalMoves({ withSan: true });
  hasOOO = false;
  for (i = 0; i < moves.length; i++) {
    if (moves[i].san === 'O-O-O') hasOOO = true;
  }
  assert.strictEqual(hasOOO, true, 'Queenside castling allowed when b1 is attacked');
});

// ---------------------------------------------------------------------------
// 5. Checkmate, Stalemate, Draws & Insufficient Material
// ---------------------------------------------------------------------------
console.log('\n[Game Termination & Draw Rules]');

test('Fools mate, Scholars mate, Smothered mate', function () {
  // Fool's mate
  var fools = new Engine();
  fools.makeMove('f3');
  fools.makeMove('e5');
  fools.makeMove('g4');
  var last = fools.makeMove('Qh4');
  assert.strictEqual(last.san, 'Qh4#');
  var st = fools.getStatus();
  assert.strictEqual(st.over, true);
  assert.strictEqual(st.result, 'black');
  assert.strictEqual(st.reason, 'checkmate');
  assert.strictEqual(st.inCheck, true);
  assert.strictEqual(st.checkSquare, Engine.algToSq('e1'));

  // Scholar's mate
  var scholars = new Engine();
  scholars.makeMove('e4');
  scholars.makeMove('e5');
  scholars.makeMove('Bc4');
  scholars.makeMove('Nc6');
  scholars.makeMove('Qh5');
  scholars.makeMove('Nf6');
  var sLast = scholars.makeMove('Qxf7');
  assert.strictEqual(sLast.san, 'Qxf7#');
  assert.strictEqual(scholars.getStatus().result, 'white');
  assert.strictEqual(scholars.getStatus().reason, 'checkmate');

  // Smothered mate: Black king on h8, rook on g8, pawns on g7, h7, White knight on h6 -> Nf7#
  var smothered = new Engine('6rk/6pp/7N/8/8/8/8/6K1 w - - 0 1');
  var smLast = smothered.makeMove('Nf7#');
  assert.ok(smLast !== null);
  assert.strictEqual(smothered.getStatus().reason, 'checkmate');
  assert.strictEqual(smothered.getStatus().result, 'white');
});

test('Stalemate detection', function () {
  var eng = new Engine('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  var st = eng.getStatus();
  assert.strictEqual(st.over, true);
  assert.strictEqual(st.result, 'draw');
  assert.strictEqual(st.reason, 'stalemate');
  assert.strictEqual(st.inCheck, false);
  assert.strictEqual(st.checkSquare, -1);
});

test('Threefold repetition detection', function () {
  var eng = new Engine();
  var seq = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];
  var i;
  for (i = 0; i < seq.length - 1; i++) {
    eng.makeMove(seq[i]);
    assert.strictEqual(eng.getStatus().over, false);
  }
  eng.makeMove(seq[seq.length - 1]);
  var st = eng.getStatus();
  assert.strictEqual(st.over, true);
  assert.strictEqual(st.result, 'draw');
  assert.strictEqual(st.reason, 'threefold');
});

test('50-move rule detection (and checkmate priority over 50-move)', function () {
  var eng = new Engine('4k3/8/8/8/8/8/R7/4K3 w - - 100 80');
  var st = eng.getStatus();
  assert.strictEqual(st.over, true);
  assert.strictEqual(st.result, 'draw');
  assert.strictEqual(st.reason, 'fifty_move');

  // Checkmate on halfmove 100 still counts as checkmate
  var mateOn100 = new Engine('6k1/5ppp/8/8/8/8/4Q3/6K1 w - - 99 60');
  mateOn100.makeMove('Qe8#');
  st = mateOn100.getStatus();
  assert.strictEqual(st.over, true);
  assert.strictEqual(st.reason, 'checkmate');
  assert.strictEqual(st.result, 'white');
});

test('Insufficient material rules (FIDE)', function () {
  var cases = [
    { fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', insufficient: true },          // K vs K
    { fen: '4k3/8/8/8/8/8/3B4/4K3 w - - 0 1', insufficient: true },         // K+B vs K
    { fen: '4k3/8/8/8/8/8/3N4/4K3 w - - 0 1', insufficient: true },         // K+N vs K
    { fen: '4k3/3b4/8/8/8/8/4B3/4K3 w - - 0 1', insufficient: true },       // K+B vs K+B same color (d7 light, e2 light)
    { fen: '4k3/3b4/8/8/8/8/3B4/4K3 w - - 0 1', insufficient: false },      // K+B vs K+B opposite color (d7 light, d2 dark)
    { fen: '4k3/8/8/8/8/8/2NN4/4K3 w - - 0 1', insufficient: false }        // K+N+N vs K (FIDE: helpmate exists)
  ];
  var i;
  for (i = 0; i < cases.length; i++) {
    var eng = new Engine(cases[i].fen);
    var st = eng.getStatus();
    if (cases[i].insufficient) {
      assert.strictEqual(st.over, true, cases[i].fen);
      assert.strictEqual(st.result, 'draw', cases[i].fen);
      assert.strictEqual(st.reason, 'insufficient_material', cases[i].fen);
    } else {
      assert.strictEqual(st.over, false, cases[i].fen);
    }
  }
});

// ---------------------------------------------------------------------------
// 6. SAN Disambiguation, FEN Roundtrip, Undo, Captured Pieces & PGN
// ---------------------------------------------------------------------------
console.log('\n[SAN, Undo, FEN, PGN & Captures]');

test('SAN disambiguation: file, rank, full square, and capture+promo+mate', function () {
  // File disambiguation: Nbd2 (Knights on b1 and f3 can both move to d2)
  var eng1 = new Engine('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
  var m1 = eng1.makeMove('Nbd2');
  assert.ok(m1 !== null);
  assert.strictEqual(m1.san, 'Nbd2');

  // Rank disambiguation: R1e3 (Rooks on e1 and e5 attacking e3)
  var eng2b = new Engine('3k4/8/8/4R3/8/8/8/4R2K w - - 0 1');
  var m2 = eng2b.makeMove('R1e3');
  assert.ok(m2 !== null);
  assert.strictEqual(m2.san, 'R1e3');

  // Full-square disambiguation: 3 Queens on a1, a5, e1 all moving to e5
  var eng3 = new Engine('6k1/8/8/Q7/8/8/8/Q3Q2K w - - 0 1');
  var m3 = eng3.makeMove('Qa1e5');
  assert.ok(m3 !== null);
  assert.strictEqual(m3.san, 'Qa1e5');

  // Capture + promotion + checkmate: axb8=Q#
  var eng4 = new Engine('1n1k4/P7/3K4/8/8/8/8/8 w - - 0 1');
  var m4 = eng4.makeMove({ from: Engine.algToSq('a7'), to: Engine.algToSq('b8'), promo: Engine.QUEEN });
  assert.ok(m4 !== null);
  assert.strictEqual(m4.san, 'axb8=Q#');
});

test('FEN roundtrip and undoMove restores exact FEN and Zobrist hash', function () {
  var eng = new Engine();
  var initFen = eng.toFen();
  var initLo = eng.zobristLo;
  var initHi = eng.zobristHi;

  var seq = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5', 'Nb3'];
  var i;
  for (i = 0; i < seq.length; i++) {
    var rec = eng.makeMove(seq[i]);
    assert.ok(rec !== null, 'Move ' + seq[i] + ' failed');
    // Verify FEN roundtrip matches Zobrist
    var reloaded = new Engine(eng.toFen());
    assert.strictEqual(reloaded.zobristLo, eng.zobristLo);
    assert.strictEqual(reloaded.zobristHi, eng.zobristHi);
  }

  for (i = seq.length - 1; i >= 0; i--) {
    var undone = eng.undoMove();
    assert.strictEqual(undone.san, seq[i]);
  }

  assert.strictEqual(eng.toFen(), initFen);
  assert.strictEqual(eng.zobristLo, initLo);
  assert.strictEqual(eng.zobristHi, initHi);
  assert.strictEqual(eng.undoMove(), null);
});

test('getCapturedPieces and toPgn output', function () {
  var eng = new Engine();
  eng.makeMove('e4');
  eng.makeMove('d5');
  eng.makeMove('exd5');
  eng.makeMove('Qxd5');
  eng.makeMove('Nc3');
  eng.makeMove('Qe6+');
  eng.makeMove('Be2');

  var cap = eng.getCapturedPieces();
  assert.deepStrictEqual(cap.white, [-Engine.PAWN]);
  assert.deepStrictEqual(cap.black, [Engine.PAWN]);
  assert.strictEqual(cap.materialDiff, 0);

  var pgn = eng.toPgn({ White: 'Alice', Black: 'Bob', Event: 'Test Match' });
  assert.ok(pgn.indexOf('[White "Alice"]') !== -1);
  assert.ok(pgn.indexOf('[Black "Bob"]') !== -1);
  assert.ok(pgn.indexOf('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qe6+ 4. Be2 *') !== -1);
});

// ---------------------------------------------------------------------------
// 7. AI Tests
// ---------------------------------------------------------------------------
console.log('\n[Chess AI & Worker]');

test('AI DIFFICULTIES metadata present', function () {
  assert.strictEqual(AI.DIFFICULTIES.beginner.maxDepth, 2);
  assert.strictEqual(AI.DIFFICULTIES.casual.maxDepth, 3);
  assert.strictEqual(AI.DIFFICULTIES.club.maxDepth, 5);
  assert.strictEqual(AI.DIFFICULTIES.master.maxDepth, 7);
});

test('AI finds Mate-in-1', function () {
  var res = AI.findBestMove('6k1/5ppp/8/8/8/8/4Q3/6K1 w - - 0 1', {
    difficulty: 'casual',
    useBook: false
  });
  assert.ok(res.move !== null);
  assert.strictEqual(res.move.san, 'Qe8#');
  assert.ok(res.score > 29000);
});

test('AI finds Mate-in-2', function () {
  // White: Kh1, Qa3, Rc1. Black: Kg8, pawns f7, g7, h7, rook a8 -> wait, Qa3-f8+!
  // Let's use classic back-rank decoy Mate-in-2:
  // White: Kg1, Qd3, Rc1. Black: Kg8, Rb8, pawns f7, g7, h7.
  // 1. Qd8+ Rxd8 2. Rxd8#? Wait, Rc1 is on c1, let's put Rd1 and Qd2?
  // Better: White Kg1, Qc3, Rd1. Black Kg8, Rf8, pawns f7, g7, h7 -> 1. Qxg7#? No g7 is defended by King.
  // Classic Anastasia/Back-rank Mate-in-2:
  // White Kg1, Qf3, Rd1. Black Kg8, Rb8, pawns f7, g7, h7, Ra7? No, if 1. Rd8+ Rxd8 2. Qxf7+? Wait f7 is pawn.
  // Simple forced Mate-in-2:
  // White Kh1, Qb3, Rd1. Black Kh8, Rg8, pawns g7, h7.
  // 1. Rd8! threatens 2. Qxg8#, if 1... Rxd8 2. Qb8?? Wait.
  // Even cleaner Mate-in-2:
  // White: Kf1, Qh5, Bc4. Black: Ke8, Qa5, pawns d7, e7, f7, g7, h7 -> 1. Qxf7+ Kd8 2. Qf8#? No, King on d8 is defended.
  // Guaranteed Mate-in-2:
  // White: Kg1, Qa2, Bf7? No: White Kg1, Qd5, Bc4. Black Kh8, Rf8, pawns g7, h7.
  // 1. Qg8+ Rxg8 2. Bxg8? No.
  // Foolproof Mate-in-2 (Ladder / Queen+Rook):
  // White: Kg1, Qa1, Rb7. Black: Kh8, pawns a7, b6 (blocked).
  // 1. Qa8 (or Qxg7#? wait no pawn on g7).
  // Let's use: White Kh2, Qf7, Rg1. Black Kh8, pawns g7, h7 -> 1. Qxg7# is mate in 1.
  // White Kh2, Qe6, Rg1. Black Kh8, Rf8, pawns g7, h7 -> 1. Qe5! or 1. Qg6? No.
  // Classic Mate-in-2: White Kg1, Qf6, Re1. Black Kh8, Rf8, pawns g7, h7 -> 1. Re8! (Wait: 1. Qxg7# is illegal? No, pawn on g7 is pinned? No, King defends g7).
  // Let's trace 1. Re8! on '5r1k/6pp/5Q2/8/8/8/8/4R1K1 w - - 0 1':
  // If 1... Qxf6?? No, Black has Rf8, so 1. Qxf8# IS Mate-in-1!
  // Move Rook to d8: '3r3k/6pp/5Q2/8/8/8/8/4R1K1 w - - 0 1':
  // 1. Qxd8# is mate in 1.
  // Put Black Rook on c8 and Bishop on f8: '2r2b1k/6pp/5Q2/8/8/8/8/4R1K1 w - - 0 1':
  // 1. Re8 Rxe8 (or 1... gxf6 2. Rxf8#) 2. Qxf8#? Wait if 1... Rxe8 2. Qxg7# is defended by Bf8!
  // Let's test a verified Mate-in-2:
  // 'r4rk1/pb3p1p/1p2p1p1/4P3/3P4/3B1Q2/PPP2PPP/R3R1K1 w - - 0 1' - no.
  // Ultra-clean forced Mate-in-2:
  // White: Kg1, Qb3, Re1. Black: Kh8, Rg8, pawns g7, h7, a6.
  //Wait: 1. Re8 Rxe8 2. Qxg8#? No Qb3 doesn't see g8!
  // Put White Queen on f3, Rook on d1, Black King on h8, pawns g7, h7, Rook on a8, Queen on b6:
  // 'r6k/6pp/1q6/8/8/5Q2/8/3R2K1 w - - 0 1': Black can play Kg8? No, 1. Rd8+ Rxd8? No, 1. Qxa8+ Qb8 2. Qxb8#? 2. Rd8+ Qxd8!
  //Wait: put Black Bishop on b8 instead of Queen on b6, and remove a8 rook? No:
  // 'r4b1k/6pp/8/8/8/5Q2/8/3R2K1 w - - 0 1': 1. Qxf8+ Rxf8 2. Rxf8#? No Rook on d1 not f1!
  // Put White Rook on f1!
  // 'r4b1k/6pp/8/8/8/5Q2/8/5RK1 w - - 0 1':
  // Wait: 1. Qxf8+ Rxf8 2. Rxf8#! (Only legal reply for Black is 1... Rxf8, then 2. Rxf8#!)
  // Let's check: can Black play anything else after 1. Qxf8+? King is on h8, g7/h7 block, f8 is occupied by White Queen protected by nothing? Wait: f1 Rook is blocked by f3 Queen? No, Queen moved to f8, so f1 Rook attacks f8! King on h8 is in check by Queen on f8. Only legal moves: 1... Rxf8, then 2. Rxf8#!
  var m2Fen = 'r4b1k/6pp/8/8/8/5Q2/8/5RK1 w - - 0 1';
  var res = AI.findBestMove(m2Fen, { difficulty: 'club', useBook: false });
  assert.ok(res.move !== null);
  assert.strictEqual(res.move.san, 'Qxf8+');
  assert.ok(res.score > 29000, 'Expected mate score, got ' + res.score);
});

test('AI captures hanging Queen', function () {
  var res = AI.findBestMove('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1', {
    difficulty: 'casual',
    useBook: false
  });
  assert.ok(res.move !== null);
  assert.strictEqual(res.move.san, 'Rxd5');
});

test('AI avoids stalemating when far ahead', function () {
  // White has K on f6, Q on e6 vs Black K on h8. Qc6/Qg6/Qf7 etc. could stalemate if careless (e.g. Qg6? stalemate!)
  var eng = new Engine('7k/8/5K2/8/8/8/4Q3/8 w - - 0 1');
  var res = AI.findBestMove(eng, { difficulty: 'club', useBook: false });
  assert.ok(res.move !== null);
  eng.makeMove(res.move);
  var st = eng.getStatus();
  assert.notStrictEqual(st.reason, 'stalemate', 'AI must not stalemate when winning');
});

test('AI uses Opening Book from starting position', function () {
  var eng = new Engine();
  var res = AI.findBestMove(eng, { difficulty: 'club' });
  assert.strictEqual(res.book, true);
  assert.ok(res.move !== null);
  assert.ok(eng.makeMove(res.move) !== null);
});

test('AI self-play 20 moves without illegal moves and respects time limit', function () {
  var eng = new Engine();
  var plies = 0;
  var maxObservedMs = 0;
  while (!eng.getStatus().over && plies < 40) {
    var t0 = Date.now();
    var res = AI.findBestMove(eng, { difficulty: 'beginner', timeLimitMs: 120, useBook: plies < 4 });
    var elapsed = Date.now() - t0;
    if (elapsed > maxObservedMs) maxObservedMs = elapsed;
    assert.ok(elapsed < 500, 'AI exceeded time budget badly: ' + elapsed + 'ms');
    assert.ok(res.move !== null, 'AI returned null move while game not over');
    var rec = eng.makeMove(res.move);
    assert.ok(rec !== null, 'AI returned illegal move: ' + JSON.stringify(res.move));
    plies++;
  }
  assert.ok(plies >= 20 || eng.getStatus().over, 'Self-play stopped prematurely at ply ' + plies);
});

test('WorkerHandler handles historyMoves, direct FEN, and error payloads', function () {
  var res1 = ShaeChess.WorkerHandler({
    data: {
      id: 1,
      historyMoves: ['e4', 'e5', 'Nf3'],
      difficulty: 'casual'
    }
  });
  assert.strictEqual(res1.id, 1);
  assert.strictEqual(res1.error, null);
  assert.ok(res1.result && res1.result.move);

  var res2 = ShaeChess.WorkerHandler({
    data: {
      id: 2,
      fen: '6k1/5ppp/8/8/8/8/4Q3/6K1 w - - 0 1',
      difficulty: 'casual',
      timeLimitMs: 200
    }
  });
  assert.strictEqual(res2.id, 2);
  assert.strictEqual(res2.error, null);
  assert.strictEqual(res2.result.move.san, 'Qe8#');

  var resErr = ShaeChess.WorkerHandler({
    data: {
      id: 3,
      fen: 'not-a-valid-fen'
    }
  });
  assert.strictEqual(resErr.id, 3);
  assert.strictEqual(resErr.result, null);
  assert.ok(typeof resErr.error === 'string' && resErr.error.length > 0);
});

console.log('\n----------------------------------------');
console.log('Tests finished: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) {
  process.exit(1);
}
