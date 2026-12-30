(function (root) {
  'use strict';

  var ShaeChess = root.ShaeChess || (root.ShaeChess = {});

  var WHITE = 1;
  var BLACK = -1;
  var PAWN = 1;
  var KNIGHT = 2;
  var BISHOP = 3;
  var ROOK = 4;
  var QUEEN = 5;
  var KING = 6;

  var FLAG_NORMAL = 0;
  var FLAG_EP = 1;
  var FLAG_CASTLE_K = 2;
  var FLAG_CASTLE_Q = 4;
  var FLAG_DOUBLE_PAWN = 8;
  var FLAG_PROMO = 16;

  var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  var FILES = 'abcdefgh';
  var RANKS = '87654321';
  var PIECE_CHARS = ['', 'P', 'N', 'B', 'R', 'Q', 'K'];
  var MATERIAL_VALUES = [0, 1, 3, 3, 5, 9, 0];
  var CAPTURE_SORT_VALUES = [0, 100, 300, 310, 500, 900, 0];

  // Knight & King delta tables
  var KNIGHT_DR = [-2, -2, -1, -1, 1, 1, 2, 2];
  var KNIGHT_DC = [-1, 1, -2, 2, -2, 2, -1, 1];
  var KING_DR = [-1, -1, -1, 0, 0, 1, 1, 1];
  var KING_DC = [-1, 0, 1, -1, 1, -1, 0, 1];
  var DIAG_DR = [-1, -1, 1, 1];
  var DIAG_DC = [-1, 1, -1, 1];
  var ORTHO_DR = [-1, 1, 0, 0];
  var ORTHO_DC = [0, 0, -1, 1];

  // Precomputed attack target lists for knights and kings
  var KNIGHT_TARGETS = new Array(64);
  var KING_TARGETS = new Array(64);
  var CASTLE_MASK = new Uint8Array(64);

  (function initTables() {
    var sq, r, c, i, nr, nc, list;
    for (sq = 0; sq < 64; sq++) {
      CASTLE_MASK[sq] = 15;
      r = sq >> 3;
      c = sq & 7;

      list = [];
      for (i = 0; i < 8; i++) {
        nr = r + KNIGHT_DR[i];
        nc = c + KNIGHT_DC[i];
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          list.push((nr << 3) | nc);
        }
      }
      KNIGHT_TARGETS[sq] = new Int8Array(list);

      list = [];
      for (i = 0; i < 8; i++) {
        nr = r + KING_DR[i];
        nc = c + KING_DC[i];
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          list.push((nr << 3) | nc);
        }
      }
      KING_TARGETS[sq] = new Int8Array(list);
    }

    CASTLE_MASK[60] &= ~3;  // e1
    CASTLE_MASK[63] &= ~1;  // h1
    CASTLE_MASK[56] &= ~2;  // a1
    CASTLE_MASK[4] &= ~12;  // e8
    CASTLE_MASK[7] &= ~4;   // h8
    CASTLE_MASK[0] &= ~8;   // a8
  })();

  // Deterministic 2x32-bit Zobrist tables
  var Z_PIECE_LO = new Uint32Array(12 * 64);
  var Z_PIECE_HI = new Uint32Array(12 * 64);
  var Z_CASTLE_LO = new Uint32Array(16);
  var Z_CASTLE_HI = new Uint32Array(16);
  var Z_EP_LO = new Uint32Array(8);
  var Z_EP_HI = new Uint32Array(8);
  var Z_TURN_LO = 0;
  var Z_TURN_HI = 0;

  (function initZobrist() {
    var seed = 0x9E3779B9;
    function nextU32() {
      seed = (seed ^ (seed << 13)) >>> 0;
      seed = (seed ^ (seed >>> 17)) >>> 0;
      seed = (seed ^ (seed << 5)) >>> 0;
      return seed >>> 0;
    }
    var i;
    for (i = 0; i < 12 * 64; i++) {
      Z_PIECE_LO[i] = nextU32();
      Z_PIECE_HI[i] = nextU32();
    }
    for (i = 0; i < 16; i++) {
      Z_CASTLE_LO[i] = nextU32();
      Z_CASTLE_HI[i] = nextU32();
    }
    for (i = 0; i < 8; i++) {
      Z_EP_LO[i] = nextU32();
      Z_EP_HI[i] = nextU32();
    }
    Z_TURN_LO = nextU32();
    Z_TURN_HI = nextU32();
  })();

  function pieceToZIndex(p) {
    // p in [-6..-1, 1..6] -> [0..11]
    return p > 0 ? (p - 1) : (5 - p);
  }

  function sqToAlg(sq) {
    if (sq < 0 || sq > 63) {
      return '';
    }
    return FILES.charAt(sq & 7) + RANKS.charAt(sq >> 3);
  }

  function algToSq(alg) {
    if (typeof alg !== 'string' || alg.length !== 2) {
      return -1;
    }
    var col = FILES.indexOf(alg.charAt(0));
    var row = RANKS.indexOf(alg.charAt(1));
    if (col === -1 || row === -1) {
      return -1;
    }
    return (row << 3) | col;
  }

  function pieceToChar(p) {
    if (p > 0 && p <= 6) {
      return PIECE_CHARS[p];
    }
    if (p < 0 && p >= -6) {
      return PIECE_CHARS[-p].toLowerCase();
    }
    return '';
  }

  function charToPiece(c) {
    if (typeof c !== 'string' || c.length !== 1) {
      return 0;
    }
    var idx = PIECE_CHARS.indexOf(c);
    if (idx > 0) {
      return idx;
    }
    idx = PIECE_CHARS.indexOf(c.toUpperCase());
    if (idx > 0) {
      return -idx;
    }
    return 0;
  }

  function Engine(fen) {
    this.board = new Int8Array(64);
    this.turnColor = WHITE;
    this.castling = 15;
    this.epSquare = -1;
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
    this.wKingSq = 60;
    this.bKingSq = 4;
    this.zobristLo = 0;
    this.zobristHi = 0;
    this.history = [];
    this.repMap = {};
    this.positionKeys = [];
    this.startFen = START_FEN;

    if (typeof fen === 'string' && fen.length > 0) {
      var res = this.loadFen(fen);
      if (!res.ok) {
        throw new Error('Invalid FEN: ' + res.error);
      }
    } else {
      this.reset();
    }
  }

  Engine.WHITE = WHITE;
  Engine.BLACK = BLACK;
  Engine.PAWN = PAWN;
  Engine.KNIGHT = KNIGHT;
  Engine.BISHOP = BISHOP;
  Engine.ROOK = ROOK;
  Engine.QUEEN = QUEEN;
  Engine.KING = KING;

  Engine.FLAG_NORMAL = FLAG_NORMAL;
  Engine.FLAG_EP = FLAG_EP;
  Engine.FLAG_CASTLE_K = FLAG_CASTLE_K;
  Engine.FLAG_CASTLE_Q = FLAG_CASTLE_Q;
  Engine.FLAG_DOUBLE_PAWN = FLAG_DOUBLE_PAWN;
  Engine.FLAG_PROMO = FLAG_PROMO;

  Engine.START_FEN = START_FEN;
  Engine.sqToAlg = sqToAlg;
  Engine.algToSq = algToSq;
  Engine.pieceToChar = pieceToChar;
  Engine.charToPiece = charToPiece;

  // Expose internal Zobrist & tables for fast AI search
  Engine._Z_PIECE_LO = Z_PIECE_LO;
  Engine._Z_PIECE_HI = Z_PIECE_HI;
  Engine._Z_CASTLE_LO = Z_CASTLE_LO;
  Engine._Z_CASTLE_HI = Z_CASTLE_HI;
  Engine._Z_EP_LO = Z_EP_LO;
  Engine._Z_EP_HI = Z_EP_HI;
  Engine._Z_TURN_LO = Z_TURN_LO;
  Engine._Z_TURN_HI = Z_TURN_HI;
  Engine._CASTLE_MASK = CASTLE_MASK;
  Engine._KNIGHT_TARGETS = KNIGHT_TARGETS;
  Engine._KING_TARGETS = KING_TARGETS;

  Engine.prototype._computeZobrist = function () {
    var lo = 0;
    var hi = 0;
    var sq, p, zi;
    for (sq = 0; sq < 64; sq++) {
      p = this.board[sq];
      if (p !== 0) {
        zi = pieceToZIndex(p) * 64 + sq;
        lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
        hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
      }
    }
    if (this.turnColor === BLACK) {
      lo = (lo ^ Z_TURN_LO) >>> 0;
      hi = (hi ^ Z_TURN_HI) >>> 0;
    }
    lo = (lo ^ Z_CASTLE_LO[this.castling]) >>> 0;
    hi = (hi ^ Z_CASTLE_HI[this.castling]) >>> 0;
    if (this.epSquare !== -1) {
      var epFile = this.epSquare & 7;
      lo = (lo ^ Z_EP_LO[epFile]) >>> 0;
      hi = (hi ^ Z_EP_HI[epFile]) >>> 0;
    }
    this.zobristLo = lo >>> 0;
    this.zobristHi = hi >>> 0;
  };

  Engine.prototype._posKey = function () {
    return this.zobristLo + ':' + this.zobristHi;
  };

  Engine.prototype.reset = function () {
    this.loadFen(START_FEN);
  };

  Engine.prototype.loadFen = function (fen) {
    if (typeof fen !== 'string') {
      return { ok: false, error: 'FEN must be a string' };
    }
    var trimmed = fen.replace(/^\s+|\s+$/g, '');
    if (!trimmed) {
      return { ok: false, error: 'FEN is empty' };
    }
    var parts = trimmed.split(/\s+/);
    if (parts.length < 4 || parts.length > 6) {
      return { ok: false, error: 'FEN must have 4 to 6 fields' };
    }

    var ranks = parts[0].split('/');
    if (ranks.length !== 8) {
      return { ok: false, error: 'FEN placement must have 8 ranks' };
    }

    var newBoard = new Int8Array(64);
    var wKings = 0;
    var bKings = 0;
    var wKingSq = -1;
    var bKingSq = -1;
    var r, i, ch, col, sq, num, piece;

    for (r = 0; r < 8; r++) {
      col = 0;
      for (i = 0; i < ranks[r].length; i++) {
        ch = ranks[r].charAt(i);
        if (ch >= '1' && ch <= '8') {
          num = parseInt(ch, 10);
          col += num;
          if (col > 8) {
            return { ok: false, error: 'Rank ' + (8 - r) + ' exceeds 8 squares' };
          }
        } else {
          piece = charToPiece(ch);
          if (piece === 0) {
            return { ok: false, error: 'Invalid piece character: ' + ch };
          }
          if (col >= 8) {
            return { ok: false, error: 'Rank ' + (8 - r) + ' exceeds 8 squares' };
          }
          if ((piece === PAWN || piece === -PAWN) && (r === 0 || r === 7)) {
            return { ok: false, error: 'Pawn cannot be on rank 1 or 8' };
          }
          sq = (r << 3) | col;
          newBoard[sq] = piece;
          if (piece === KING) {
            wKings++;
            wKingSq = sq;
          } else if (piece === -KING) {
            bKings++;
            bKingSq = sq;
          }
          col++;
        }
      }
      if (col !== 8) {
        return { ok: false, error: 'Rank ' + (8 - r) + ' does not have 8 squares' };
      }
    }

    if (wKings !== 1 || bKings !== 1) {
      return { ok: false, error: 'Board must have exactly one White king and one Black king' };
    }

    var turnColor;
    if (parts[1] === 'w') {
      turnColor = WHITE;
    } else if (parts[1] === 'b') {
      turnColor = BLACK;
    } else {
      return { ok: false, error: 'Invalid active color: ' + parts[1] };
    }

    var castling = 0;
    var cStr = parts[2];
    if (cStr !== '-') {
      for (i = 0; i < cStr.length; i++) {
        ch = cStr.charAt(i);
        if (ch === 'K' && (castling & 1) === 0) {
          castling |= 1;
        } else if (ch === 'Q' && (castling & 2) === 0) {
          castling |= 2;
        } else if (ch === 'k' && (castling & 4) === 0) {
          castling |= 4;
        } else if (ch === 'q' && (castling & 8) === 0) {
          castling |= 8;
        } else {
          return { ok: false, error: 'Invalid castling field: ' + cStr };
        }
      }
    }

    var epSquare = -1;
    var epStr = parts[3];
    if (epStr !== '-') {
      epSquare = algToSq(epStr);
      if (epSquare === -1) {
        return { ok: false, error: 'Invalid en passant square: ' + epStr };
      }
      var epRow = epSquare >> 3;
      if ((turnColor === WHITE && epRow !== 2) || (turnColor === BLACK && epRow !== 5)) {
        return { ok: false, error: 'En passant square on wrong rank for active color' };
      }
    }

    var halfmove = 0;
    if (parts.length >= 5) {
      if (!/^\d+$/.test(parts[4])) {
        return { ok: false, error: 'Invalid halfmove clock: ' + parts[4] };
      }
      halfmove = parseInt(parts[4], 10);
    }

    var fullmove = 1;
    if (parts.length === 6) {
      if (!/^\d+$/.test(parts[5]) || parseInt(parts[5], 10) < 1) {
        return { ok: false, error: 'Invalid fullmove number: ' + parts[5] };
      }
      fullmove = parseInt(parts[5], 10);
    }

    // Validate opponent king is not left in check
    var savedBoard = this.board;
    this.board = newBoard;
    var nonActiveKingSq = (turnColor === WHITE) ? bKingSq : wKingSq;
    var invalidCheck = this.isSquareAttacked(nonActiveKingSq, turnColor);
    if (invalidCheck) {
      this.board = savedBoard;
      return { ok: false, error: 'Side not to move is in check' };
    }

    this.board = newBoard;
    this.turnColor = turnColor;
    this.castling = castling;
    this.epSquare = epSquare;
    this.halfmoveClock = halfmove;
    this.fullmoveNumber = fullmove;
    this.wKingSq = wKingSq;
    this.bKingSq = bKingSq;
    this._computeZobrist();

    this.history = [];
    this.repMap = {};
    var key = this._posKey();
    this.repMap[key] = 1;
    this.positionKeys = [key];
    this.startFen = this.toFen();

    return { ok: true };
  };

  Engine.prototype.toFen = function () {
    var r, c, empty, p, rows = [];
    for (r = 0; r < 8; r++) {
      var line = '';
      empty = 0;
      for (c = 0; c < 8; c++) {
        p = this.board[(r << 3) | c];
        if (p === 0) {
          empty++;
        } else {
          if (empty > 0) {
            line += empty;
            empty = 0;
          }
          line += pieceToChar(p);
        }
      }
      if (empty > 0) {
        line += empty;
      }
      rows.push(line);
    }

    var cStr = '';
    if (this.castling & 1) cStr += 'K';
    if (this.castling & 2) cStr += 'Q';
    if (this.castling & 4) cStr += 'k';
    if (this.castling & 8) cStr += 'q';
    if (!cStr) cStr = '-';

    var epStr = this.epSquare === -1 ? '-' : sqToAlg(this.epSquare);
    var turnStr = this.turnColor === WHITE ? 'w' : 'b';

    return rows.join('/') + ' ' + turnStr + ' ' + cStr + ' ' + epStr + ' ' +
      this.halfmoveClock + ' ' + this.fullmoveNumber;
  };

  Engine.prototype.turn = function () {
    return this.turnColor;
  };

  Engine.prototype.getBoard = function () {
    var copy = new Int8Array(64);
    var i;
    for (i = 0; i < 64; i++) {
      copy[i] = this.board[i];
    }
    return copy;
  };

  Engine.prototype.getPiece = function (sq) {
    if (sq < 0 || sq > 63) {
      return 0;
    }
    return this.board[sq];
  };

  Engine.prototype.findKing = function (color) {
    var c = (color === undefined) ? this.turnColor : color;
    return c === WHITE ? this.wKingSq : this.bKingSq;
  };

  Engine.prototype.isSquareAttacked = function (sq, byColor) {
    var board = this.board;
    var r = sq >> 3;
    var c = sq & 7;
    var i, nr, nc, p, targets;

    // 1. Pawn attacks
    if (byColor === WHITE) {
      if (r < 7) {
        if (c > 0 && board[sq + 7] === PAWN) return true;
        if (c < 7 && board[sq + 9] === PAWN) return true;
      }
    } else {
      if (r > 0) {
        if (c > 0 && board[sq - 9] === -PAWN) return true;
        if (c < 7 && board[sq - 7] === -PAWN) return true;
      }
    }

    // 2. Knight attacks
    var attKnight = byColor * KNIGHT;
    targets = KNIGHT_TARGETS[sq];
    for (i = 0; i < targets.length; i++) {
      if (board[targets[i]] === attKnight) {
        return true;
      }
    }

    // 3. King attacks
    var attKing = byColor * KING;
    targets = KING_TARGETS[sq];
    for (i = 0; i < targets.length; i++) {
      if (board[targets[i]] === attKing) {
        return true;
      }
    }

    // 4. Diagonal rays (Bishop / Queen)
    var attBishop = byColor * BISHOP;
    var attQueen = byColor * QUEEN;
    for (i = 0; i < 4; i++) {
      var dr = DIAG_DR[i];
      var dc = DIAG_DC[i];
      nr = r + dr;
      nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        p = board[(nr << 3) | nc];
        if (p !== 0) {
          if (p === attBishop || p === attQueen) {
            return true;
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    // 5. Orthogonal rays (Rook / Queen)
    var attRook = byColor * ROOK;
    for (i = 0; i < 4; i++) {
      var odr = ORTHO_DR[i];
      var odc = ORTHO_DC[i];
      nr = r + odr;
      nc = c + odc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        p = board[(nr << 3) | nc];
        if (p !== 0) {
          if (p === attRook || p === attQueen) {
            return true;
          }
          break;
        }
        nr += odr;
        nc += odc;
      }
    }

    return false;
  };

  Engine.prototype.isInCheck = function (color) {
    var c = (color === undefined) ? this.turnColor : color;
    var kSq = (c === WHITE) ? this.wKingSq : this.bKingSq;
    return this.isSquareAttacked(kSq, -c);
  };

  // Fast internal make/unmake for legality test, perft, and AI search
  Engine.prototype._makeMoveFast = function (from, to, promo, flags) {
    var board = this.board;
    var piece = board[from];
    var absPiece = piece > 0 ? piece : -piece;
    var turn = this.turnColor;
    var captured = board[to];
    var zi;

    var state = {
      from: from,
      to: to,
      piece: piece,
      captured: captured,
      promo: promo,
      flags: flags,
      castling: this.castling,
      epSquare: this.epSquare,
      halfmoveClock: this.halfmoveClock,
      zobristLo: this.zobristLo,
      zobristHi: this.zobristHi
    };

    var lo = this.zobristLo;
    var hi = this.zobristHi;

    // Remove old EP from Zobrist
    if (this.epSquare !== -1) {
      var oldEpF = this.epSquare & 7;
      lo = (lo ^ Z_EP_LO[oldEpF]) >>> 0;
      hi = (hi ^ Z_EP_HI[oldEpF]) >>> 0;
    }

    // Remove old castling from Zobrist
    lo = (lo ^ Z_CASTLE_LO[this.castling]) >>> 0;
    hi = (hi ^ Z_CASTLE_HI[this.castling]) >>> 0;

    // Remove moving piece from 'from'
    zi = pieceToZIndex(piece) * 64 + from;
    lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
    hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
    board[from] = 0;

    // Handle capture on 'to' or EP
    if (flags === FLAG_EP) {
      var epCapSq = (turn === WHITE) ? (to + 8) : (to - 8);
      state.captured = board[epCapSq];
      zi = pieceToZIndex(state.captured) * 64 + epCapSq;
      lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
      hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
      board[epCapSq] = 0;
    } else if (captured !== 0) {
      zi = pieceToZIndex(captured) * 64 + to;
      lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
      hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
    }

    // Place piece (or promoted piece) on 'to'
    var placed = promo !== 0 ? (turn * promo) : piece;
    board[to] = placed;
    zi = pieceToZIndex(placed) * 64 + to;
    lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
    hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;

    // Update King square & handle castling rook
    if (absPiece === KING) {
      if (turn === WHITE) {
        this.wKingSq = to;
      } else {
        this.bKingSq = to;
      }
      if (flags === FLAG_CASTLE_K) {
        var rFromK = to + 1;
        var rToK = to - 1;
        var rookK = board[rFromK];
        board[rFromK] = 0;
        board[rToK] = rookK;
        zi = pieceToZIndex(rookK) * 64 + rFromK;
        lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
        hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
        zi = pieceToZIndex(rookK) * 64 + rToK;
        lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
        hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
      } else if (flags === FLAG_CASTLE_Q) {
        var rFromQ = to - 2;
        var rToQ = to + 1;
        var rookQ = board[rFromQ];
        board[rFromQ] = 0;
        board[rToQ] = rookQ;
        zi = pieceToZIndex(rookQ) * 64 + rFromQ;
        lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
        hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
        zi = pieceToZIndex(rookQ) * 64 + rToQ;
        lo = (lo ^ Z_PIECE_LO[zi]) >>> 0;
        hi = (hi ^ Z_PIECE_HI[zi]) >>> 0;
      }
    }

    // Update castling rights
    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    lo = (lo ^ Z_CASTLE_LO[this.castling]) >>> 0;
    hi = (hi ^ Z_CASTLE_HI[this.castling]) >>> 0;

    // Update EP square
    if (flags === FLAG_DOUBLE_PAWN) {
      this.epSquare = (from + to) >> 1;
      var newEpF = this.epSquare & 7;
      lo = (lo ^ Z_EP_LO[newEpF]) >>> 0;
      hi = (hi ^ Z_EP_HI[newEpF]) >>> 0;
    } else {
      this.epSquare = -1;
    }

    // Update halfmove & fullmove & turn
    if (absPiece === PAWN || state.captured !== 0) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock++;
    }
    if (turn === BLACK) {
      this.fullmoveNumber++;
    }
    this.turnColor = -turn;
    lo = (lo ^ Z_TURN_LO) >>> 0;
    hi = (hi ^ Z_TURN_HI) >>> 0;

    this.zobristLo = lo >>> 0;
    this.zobristHi = hi >>> 0;

    return state;
  };

  Engine.prototype._unmakeMoveFast = function (state) {
    var board = this.board;
    var from = state.from;
    var to = state.to;
    var piece = state.piece;
    var absPiece = piece > 0 ? piece : -piece;
    var flags = state.flags;

    this.turnColor = -this.turnColor;
    var turn = this.turnColor;
    if (turn === BLACK) {
      this.fullmoveNumber--;
    }

    board[from] = piece;

    if (flags === FLAG_EP) {
      board[to] = 0;
      var epCapSq = (turn === WHITE) ? (to + 8) : (to - 8);
      board[epCapSq] = state.captured;
    } else {
      board[to] = state.captured;
    }

    if (absPiece === KING) {
      if (turn === WHITE) {
        this.wKingSq = from;
      } else {
        this.bKingSq = from;
      }
      if (flags === FLAG_CASTLE_K) {
        var rFromK = to + 1;
        var rToK = to - 1;
        board[rFromK] = board[rToK];
        board[rToK] = 0;
      } else if (flags === FLAG_CASTLE_Q) {
        var rFromQ = to - 2;
        var rToQ = to + 1;
        board[rFromQ] = board[rToQ];
        board[rToQ] = 0;
      }
    }

    this.castling = state.castling;
    this.epSquare = state.epSquare;
    this.halfmoveClock = state.halfmoveClock;
    this.zobristLo = state.zobristLo;
    this.zobristHi = state.zobristHi;
  };

  // Generates pseudo-legal moves into packed Int32Array buffer [from, to, promo, flags, captured]
  // Actually returns array of move objects when called via public API, or fills packed buffer for perft/AI
  Engine.prototype._generatePseudoPacked = function (outBuf, startIdx, capturesOnly) {
    var board = this.board;
    var turn = this.turnColor;
    var idx = startIdx;
    var sq, p, absP, r, c, to, cap, nr, nc, i, targets, kSq;

    for (sq = 0; sq < 64; sq++) {
      p = board[sq];
      if (p === 0 || (p > 0 ? WHITE : BLACK) !== turn) {
        continue;
      }
      absP = p > 0 ? p : -p;
      r = sq >> 3;
      c = sq & 7;

      if (absP === PAWN) {
        var dir = turn === WHITE ? -8 : 8;
        var startRow = turn === WHITE ? 6 : 1;
        var promoRow = turn === WHITE ? 0 : 7;
        var nextRow = r + (turn === WHITE ? -1 : 1);

        // Forward push
        to = sq + dir;
        if (board[to] === 0) {
          if (nextRow === promoRow) {
            outBuf[idx++] = fromParts(sq, to, PAWN, 0, QUEEN, FLAG_PROMO);
            outBuf[idx++] = fromParts(sq, to, PAWN, 0, ROOK, FLAG_PROMO);
            outBuf[idx++] = fromParts(sq, to, PAWN, 0, BISHOP, FLAG_PROMO);
            outBuf[idx++] = fromParts(sq, to, PAWN, 0, KNIGHT, FLAG_PROMO);
          } else if (!capturesOnly) {
            outBuf[idx++] = fromParts(sq, to, PAWN, 0, 0, FLAG_NORMAL);
            if (r === startRow) {
              var to2 = to + dir;
              if (board[to2] === 0) {
                outBuf[idx++] = fromParts(sq, to2, PAWN, 0, 0, FLAG_DOUBLE_PAWN);
              }
            }
          }
        }

        // Captures (left and right)
        var capOffsets = turn === WHITE ? [-9, -7] : [7, 9];
        for (i = 0; i < 2; i++) {
          var dc = (i === 0) ? -1 : 1;
          nc = c + dc;
          if (nc < 0 || nc > 7) {
            continue;
          }
          to = sq + capOffsets[i];
          cap = board[to];
          if (cap !== 0 && (cap > 0 ? WHITE : BLACK) !== turn) {
            var absCap = cap > 0 ? cap : -cap;
            if (nextRow === promoRow) {
              outBuf[idx++] = fromParts(sq, to, PAWN, absCap, QUEEN, FLAG_PROMO);
              outBuf[idx++] = fromParts(sq, to, PAWN, absCap, ROOK, FLAG_PROMO);
              outBuf[idx++] = fromParts(sq, to, PAWN, absCap, BISHOP, FLAG_PROMO);
              outBuf[idx++] = fromParts(sq, to, PAWN, absCap, KNIGHT, FLAG_PROMO);
            } else {
              outBuf[idx++] = fromParts(sq, to, PAWN, absCap, 0, FLAG_NORMAL);
            }
          } else if (to === this.epSquare) {
            outBuf[idx++] = fromParts(sq, to, PAWN, PAWN, 0, FLAG_EP);
          }
        }
      } else if (absP === KNIGHT) {
        targets = KNIGHT_TARGETS[sq];
        for (i = 0; i < targets.length; i++) {
          to = targets[i];
          cap = board[to];
          if (cap === 0) {
            if (!capturesOnly) {
              outBuf[idx++] = fromParts(sq, to, KNIGHT, 0, 0, FLAG_NORMAL);
            }
          } else if ((cap > 0 ? WHITE : BLACK) !== turn) {
            outBuf[idx++] = fromParts(sq, to, KNIGHT, cap > 0 ? cap : -cap, 0, FLAG_NORMAL);
          }
        }
      } else if (absP === KING) {
        targets = KING_TARGETS[sq];
        for (i = 0; i < targets.length; i++) {
          to = targets[i];
          cap = board[to];
          if (cap === 0) {
            if (!capturesOnly) {
              outBuf[idx++] = fromParts(sq, to, KING, 0, 0, FLAG_NORMAL);
            }
          } else if ((cap > 0 ? WHITE : BLACK) !== turn) {
            outBuf[idx++] = fromParts(sq, to, KING, cap > 0 ? cap : -cap, 0, FLAG_NORMAL);
          }
        }
        // Castling
        if (!capturesOnly) {
          if (turn === WHITE && sq === 60) {
            if ((this.castling & 1) !== 0 && board[61] === 0 && board[62] === 0 && board[63] === ROOK) {
              if (!this.isSquareAttacked(60, BLACK) && !this.isSquareAttacked(61, BLACK) && !this.isSquareAttacked(62, BLACK)) {
                outBuf[idx++] = fromParts(60, 62, KING, 0, 0, FLAG_CASTLE_K);
              }
            }
            if ((this.castling & 2) !== 0 && board[59] === 0 && board[58] === 0 && board[57] === 0 && board[56] === ROOK) {
              if (!this.isSquareAttacked(60, BLACK) && !this.isSquareAttacked(59, BLACK) && !this.isSquareAttacked(58, BLACK)) {
                outBuf[idx++] = fromParts(60, 58, KING, 0, 0, FLAG_CASTLE_Q);
              }
            }
          } else if (turn === BLACK && sq === 4) {
            if ((this.castling & 4) !== 0 && board[5] === 0 && board[6] === 0 && board[7] === -ROOK) {
              if (!this.isSquareAttacked(4, WHITE) && !this.isSquareAttacked(5, WHITE) && !this.isSquareAttacked(6, WHITE)) {
                outBuf[idx++] = fromParts(4, 6, KING, 0, 0, FLAG_CASTLE_K);
              }
            }
            if ((this.castling & 8) !== 0 && board[3] === 0 && board[2] === 0 && board[1] === 0 && board[0] === -ROOK) {
              if (!this.isSquareAttacked(4, WHITE) && !this.isSquareAttacked(3, WHITE) && !this.isSquareAttacked(2, WHITE)) {
                outBuf[idx++] = fromParts(4, 2, KING, 0, 0, FLAG_CASTLE_Q);
              }
            }
          }
        }
      } else {
        // Sliding pieces (Bishop, Rook, Queen)
        if (absP === BISHOP || absP === QUEEN) {
          for (i = 0; i < 4; i++) {
            var dr = DIAG_DR[i];
            var dcD = DIAG_DC[i];
            nr = r + dr;
            nc = c + dcD;
            while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              to = (nr << 3) | nc;
              cap = board[to];
              if (cap === 0) {
                if (!capturesOnly) {
                  outBuf[idx++] = fromParts(sq, to, absP, 0, 0, FLAG_NORMAL);
                }
              } else {
                if ((cap > 0 ? WHITE : BLACK) !== turn) {
                  outBuf[idx++] = fromParts(sq, to, absP, cap > 0 ? cap : -cap, 0, FLAG_NORMAL);
                }
                break;
              }
              nr += dr;
              nc += dcD;
            }
          }
        }
        if (absP === ROOK || absP === QUEEN) {
          for (i = 0; i < 4; i++) {
            var odr = ORTHO_DR[i];
            var odc = ORTHO_DC[i];
            nr = r + odr;
            nc = c + odc;
            while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              to = (nr << 3) | nc;
              cap = board[to];
              if (cap === 0) {
                if (!capturesOnly) {
                  outBuf[idx++] = fromParts(sq, to, absP, 0, 0, FLAG_NORMAL);
                }
              } else {
                if ((cap > 0 ? WHITE : BLACK) !== turn) {
                  outBuf[idx++] = fromParts(sq, to, absP, cap > 0 ? cap : -cap, 0, FLAG_NORMAL);
                }
                break;
              }
              nr += odr;
              nc += odc;
            }
          }
        }
      }
    }
    return idx;
  };

  function fromParts(from, to, absPiece, absCap, promo, flags) {
    return (from & 63) |
      ((to & 63) << 6) |
      ((absPiece & 7) << 12) |
      ((absCap & 7) << 15) |
      ((promo & 7) << 18) |
      ((flags & 31) << 21);
  }

  Engine._packMove = fromParts;

  Engine.prototype._attachSan = function (moves) {
    var i, j, m, base, sameFile, sameRank, other;
    for (i = 0; i < moves.length; i++) {
      m = moves[i];
      if (m.flags === FLAG_CASTLE_K) {
        base = 'O-O';
      } else if (m.flags === FLAG_CASTLE_Q) {
        base = 'O-O-O';
      } else {
        var absP = m.piece > 0 ? m.piece : -m.piece;
        if (absP === PAWN) {
          base = '';
          if (m.captured !== 0) {
            base += FILES.charAt(m.from & 7) + 'x';
          }
          base += sqToAlg(m.to);
          if (m.promo !== 0) {
            base += '=' + PIECE_CHARS[m.promo];
          }
        } else {
          base = PIECE_CHARS[absP];
          sameFile = false;
          sameRank = false;
          var hasAmbiguity = false;
          var fromCol = m.from & 7;
          var fromRow = m.from >> 3;
          for (j = 0; j < moves.length; j++) {
            if (i === j) continue;
            other = moves[j];
            if (other.piece === m.piece && other.to === m.to) {
              hasAmbiguity = true;
              if ((other.from & 7) === fromCol) {
                sameFile = true;
              }
              if ((other.from >> 3) === fromRow) {
                sameRank = true;
              }
            }
          }
          if (hasAmbiguity) {
            if (!sameFile) {
              base += FILES.charAt(fromCol);
            } else if (!sameRank) {
              base += RANKS.charAt(fromRow);
            } else {
              base += sqToAlg(m.from);
            }
          }
          if (m.captured !== 0) {
            base += 'x';
          }
          base += sqToAlg(m.to);
        }
      }

      // Check / Checkmate suffix
      var st = this._makeMoveFast(m.from, m.to, m.promo, m.flags);
      var inChk = this.isInCheck();
      if (inChk) {
        if (this._hasAnyLegalMove()) {
          base += '+';
        } else {
          base += '#';
        }
      }
      this._unmakeMoveFast(st);
      m.san = base;
    }
  };

  Engine.prototype._hasAnyLegalMove = function () {
    var buf = new Int32Array(256);
    var count = this._generatePseudoPacked(buf, 0, false);
    var turn = this.turnColor;
    var i, packed, from, to, promo, flags, st, kSq, oppAttack;
    for (i = 0; i < count; i++) {
      packed = buf[i];
      from = packed & 63;
      to = (packed >> 6) & 63;
      promo = (packed >> 18) & 7;
      flags = (packed >> 21) & 31;
      st = this._makeMoveFast(from, to, promo, flags);
      kSq = (turn === WHITE) ? this.wKingSq : this.bKingSq;
      oppAttack = this.isSquareAttacked(kSq, -turn);
      this._unmakeMoveFast(st);
      if (!oppAttack) {
        return true;
      }
    }
    return false;
  };

  Engine.prototype.generateLegalMoves = function (opts) {
    var hasFilterFrom = opts && opts.from !== undefined && opts.from !== null;
    var filterFrom = hasFilterFrom ? opts.from : -1;
    var capturesOnly = !!(opts && opts.capturesOnly);
    var withSan = !!(opts && opts.withSan);

    var buf = new Int32Array(256);
    var count = this._generatePseudoPacked(buf, 0, capturesOnly);
    var turn = this.turnColor;
    var moves = [];
    var i, packed, from, to, absPiece, absCap, promo, flags, st, kSq, oppAttack;

    for (i = 0; i < count; i++) {
      packed = buf[i];
      from = packed & 63;
      // Note: if withSan is true AND filterFrom is set, we still need all same-piece moves
      // for accurate SAN disambiguation, so we filter after SAN if needed.
      if (hasFilterFrom && !withSan && from !== filterFrom) {
        continue;
      }
      to = (packed >> 6) & 63;
      absPiece = (packed >> 12) & 7;
      absCap = (packed >> 15) & 7;
      promo = (packed >> 18) & 7;
      flags = (packed >> 21) & 31;

      st = this._makeMoveFast(from, to, promo, flags);
      kSq = (turn === WHITE) ? this.wKingSq : this.bKingSq;
      oppAttack = this.isSquareAttacked(kSq, -turn);
      this._unmakeMoveFast(st);

      if (!oppAttack) {
        moves.push({
          from: from,
          to: to,
          piece: turn * absPiece,
          captured: absCap === 0 ? 0 : (-turn * absCap),
          promo: promo,
          flags: flags
        });
      }
    }

    if (withSan && moves.length > 0) {
      this._attachSan(moves);
      if (hasFilterFrom) {
        var filtered = [];
        for (i = 0; i < moves.length; i++) {
          if (moves[i].from === filterFrom) {
            filtered.push(moves[i]);
          }
        }
        return filtered;
      }
    }

    return moves;
  };

  function parsePromo(val) {
    if (!val) return 0;
    if (typeof val === 'number') {
      var av = val > 0 ? val : -val;
      return (av >= KNIGHT && av <= QUEEN) ? av : 0;
    }
    if (typeof val === 'string') {
      var u = val.toUpperCase();
      if (u === 'Q') return QUEEN;
      if (u === 'R') return ROOK;
      if (u === 'B') return BISHOP;
      if (u === 'N') return KNIGHT;
    }
    return 0;
  }

  Engine.prototype.makeMove = function (moveOrSan) {
    if (!moveOrSan) {
      return null;
    }
    var legal = this.generateLegalMoves({ withSan: true });
    var target = null;
    var i;

    if (typeof moveOrSan === 'string') {
      var clean = moveOrSan.replace(/[+#!?]+$/g, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
      for (i = 0; i < legal.length; i++) {
        var legalClean = legal[i].san.replace(/[+#!?]+$/g, '');
        if (legal[i].san === moveOrSan || legalClean === clean) {
          target = legal[i];
          break;
        }
      }
    } else if (typeof moveOrSan === 'object') {
      var reqFrom = typeof moveOrSan.from === 'string' ? algToSq(moveOrSan.from) : moveOrSan.from;
      var reqTo = typeof moveOrSan.to === 'string' ? algToSq(moveOrSan.to) : moveOrSan.to;
      var reqPromo = parsePromo(moveOrSan.promo);
      for (i = 0; i < legal.length; i++) {
        if (legal[i].from === reqFrom && legal[i].to === reqTo && legal[i].promo === reqPromo) {
          target = legal[i];
          break;
        }
      }
    }

    if (!target) {
      return null;
    }

    var fenBefore = this.toFen();
    var prevFullmove = this.fullmoveNumber;
    var st = this._makeMoveFast(target.from, target.to, target.promo, target.flags);
    var fenAfter = this.toFen();
    var posKey = this._posKey();

    this.repMap[posKey] = (this.repMap[posKey] || 0) + 1;
    this.positionKeys.push(posKey);

    var record = {
      from: target.from,
      to: target.to,
      piece: target.piece,
      captured: target.captured,
      promo: target.promo,
      flags: target.flags,
      san: target.san,
      fenBefore: fenBefore,
      fenAfter: fenAfter,
      zobristLo: this.zobristLo,
      zobristHi: this.zobristHi,
      _state: st,
      _posKey: posKey,
      _prevFullmove: prevFullmove
    };

    this.history.push(record);

    return {
      from: record.from,
      to: record.to,
      piece: record.piece,
      captured: record.captured,
      promo: record.promo,
      flags: record.flags,
      san: record.san,
      fenBefore: record.fenBefore,
      fenAfter: record.fenAfter,
      zobristLo: record.zobristLo,
      zobristHi: record.zobristHi
    };
  };

  Engine.prototype.undoMove = function () {
    if (this.history.length === 0) {
      return null;
    }
    var record = this.history.pop();
    var key = this.positionKeys.pop();
    if (this.repMap[key]) {
      this.repMap[key]--;
      if (this.repMap[key] <= 0) {
        delete this.repMap[key];
      }
    }
    this._unmakeMoveFast(record._state);

    return {
      from: record.from,
      to: record.to,
      piece: record.piece,
      captured: record.captured,
      promo: record.promo,
      flags: record.flags,
      san: record.san,
      fenBefore: record.fenBefore,
      fenAfter: record.fenAfter,
      zobristLo: record.zobristLo,
      zobristHi: record.zobristHi
    };
  };

  Engine.prototype._isInsufficientMaterial = function () {
    var board = this.board;
    var wn = 0, wb = 0, bn = 0, bb = 0;
    var bishopSqColor = -1;
    var sq, p, absP, sqColor;

    for (sq = 0; sq < 64; sq++) {
      p = board[sq];
      if (p === 0) continue;
      absP = p > 0 ? p : -p;
      if (absP === PAWN || absP === ROOK || absP === QUEEN) {
        return false;
      }
      if (absP === KNIGHT) {
        if (p > 0) wn++; else bn++;
      } else if (absP === BISHOP) {
        if (p > 0) wb++; else bb++;
        sqColor = ((sq >> 3) + (sq & 7)) & 1;
        if (bishopSqColor === -1) {
          bishopSqColor = sqColor;
        } else if (bishopSqColor !== sqColor) {
          bishopSqColor = -2; // Mixed bishop square colors
        }
      }
    }

    var totalMinors = wn + wb + bn + bb;
    if (totalMinors <= 1) {
      return true;
    }
    // K+B(s) vs K+B(s) all on the same square color
    if (wn === 0 && bn === 0 && bishopSqColor >= 0) {
      return true;
    }
    return false;
  };

  Engine.prototype.getStatus = function () {
    var inChk = this.isInCheck();
    var checkSq = inChk ? this.findKing(this.turnColor) : -1;
    var hasMoves = this._hasAnyLegalMove();

    var over = false;
    var result = null;
    var reason = null;

    if (!hasMoves) {
      over = true;
      if (inChk) {
        reason = 'checkmate';
        result = (this.turnColor === WHITE) ? 'black' : 'white';
      } else {
        reason = 'stalemate';
        result = 'draw';
      }
    } else if ((this.repMap[this._posKey()] || 0) >= 3) {
      over = true;
      reason = 'threefold';
      result = 'draw';
    } else if (this.halfmoveClock >= 100) {
      over = true;
      reason = 'fifty_move';
      result = 'draw';
    } else if (this._isInsufficientMaterial()) {
      over = true;
      reason = 'insufficient_material';
      result = 'draw';
    }

    return {
      over: over,
      result: result,
      reason: reason,
      inCheck: inChk,
      checkSquare: checkSq,
      turn: this.turnColor,
      halfmoveClock: this.halfmoveClock,
      fullmoveNumber: this.fullmoveNumber
    };
  };

  Engine.prototype.getCapturedPieces = function () {
    var whiteCap = [];
    var blackCap = [];
    var i, rec, p;

    for (i = 0; i < this.history.length; i++) {
      rec = this.history[i];
      if (rec.captured !== 0) {
        if (rec.piece > 0) {
          whiteCap.push(rec.captured);
        } else {
          blackCap.push(rec.captured);
        }
      }
    }

    function sortHighToLow(a, b) {
      var va = CAPTURE_SORT_VALUES[a > 0 ? a : -a];
      var vb = CAPTURE_SORT_VALUES[b > 0 ? b : -b];
      return vb - va;
    }

    whiteCap.sort(sortHighToLow);
    blackCap.sort(sortHighToLow);

    var wMat = 0;
    var bMat = 0;
    for (i = 0; i < 64; i++) {
      p = this.board[i];
      if (p > 0) {
        wMat += MATERIAL_VALUES[p];
      } else if (p < 0) {
        bMat += MATERIAL_VALUES[-p];
      }
    }

    return {
      white: whiteCap,
      black: blackCap,
      materialDiff: wMat - bMat
    };
  };

  Engine.prototype.getHistory = function () {
    var out = [];
    var i, r;
    for (i = 0; i < this.history.length; i++) {
      r = this.history[i];
      out.push({
        from: r.from,
        to: r.to,
        piece: r.piece,
        captured: r.captured,
        promo: r.promo,
        flags: r.flags,
        san: r.san,
        fenBefore: r.fenBefore,
        fenAfter: r.fenAfter,
        zobristLo: r.zobristLo,
        zobristHi: r.zobristHi
      });
    }
    return out;
  };

  Engine.prototype.getPositionHashes = function () {
    return this.positionKeys.slice();
  };

  Engine.prototype.toPgn = function (headers) {
    var status = this.getStatus();
    var autoResult = '*';
    if (status.result === 'white') autoResult = '1-0';
    else if (status.result === 'black') autoResult = '0-1';
    else if (status.result === 'draw') autoResult = '1/2-1/2';

    var h = headers || {};
    var now = new Date();
    var yyyy = now.getFullYear();
    var mm = now.getMonth() + 1;
    var dd = now.getDate();
    var dateStr = yyyy + '.' + (mm < 10 ? '0' + mm : mm) + '.' + (dd < 10 ? '0' + dd : dd);

    var lines = [];
    lines.push('[Event "' + (h.Event || 'Shae Chess Game') + '"]');
    lines.push('[Site "' + (h.Site || 'Local') + '"]');
    lines.push('[Date "' + (h.Date || dateStr) + '"]');
    lines.push('[Round "' + (h.Round || '1') + '"]');
    lines.push('[White "' + (h.White || 'White') + '"]');
    lines.push('[Black "' + (h.Black || 'Black') + '"]');
    lines.push('[Result "' + (h.Result || autoResult) + '"]');

    if (this.startFen !== START_FEN) {
      lines.push('[SetUp "1"]');
      lines.push('[FEN "' + this.startFen + '"]');
    }

    var movesText = [];
    var i, rec, fenParts, startTurn, moveNum;
    if (this.history.length > 0) {
      for (i = 0; i < this.history.length; i++) {
        rec = this.history[i];
        if (rec.piece > 0) {
          movesText.push(rec._prevFullmove + '. ' + rec.san);
        } else {
          if (i === 0) {
            movesText.push(rec._prevFullmove + '... ' + rec.san);
          } else {
            movesText.push(rec.san);
          }
        }
      }
    }
    movesText.push(h.Result || autoResult);

    return lines.join('\n') + '\n\n' + movesText.join(' ');
  };

  // Fast recursive Perft using preallocated per-ply buffer
  var PERFT_BUF = new Int32Array(16 * 256);

  Engine.prototype._perftRec = function (depth, ply) {
    if (depth === 0) {
      return 1;
    }
    var base = ply * 256;
    var end = this._generatePseudoPacked(PERFT_BUF, base, false);
    var turn = this.turnColor;
    var nodes = 0;
    var i, packed, from, to, promo, flags, st, kSq, oppAttack;

    for (i = base; i < end; i++) {
      packed = PERFT_BUF[i];
      from = packed & 63;
      to = (packed >> 6) & 63;
      promo = (packed >> 18) & 7;
      flags = (packed >> 21) & 31;

      st = this._makeMoveFast(from, to, promo, flags);
      kSq = (turn === WHITE) ? this.wKingSq : this.bKingSq;
      oppAttack = this.isSquareAttacked(kSq, -turn);
      if (!oppAttack) {
        if (depth === 1) {
          nodes++;
        } else {
          nodes += this._perftRec(depth - 1, ply + 1);
        }
      }
      this._unmakeMoveFast(st);
    }
    return nodes;
  };

  Engine.prototype.perft = function (depth) {
    if (depth <= 0) {
      return 1;
    }
    return this._perftRec(depth, 0);
  };

  ShaeChess.Engine = Engine;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShaeChess;
  }
})(typeof self !== 'undefined' ? self : global);
