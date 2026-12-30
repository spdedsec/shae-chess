(function (root) {
  'use strict';

  if (typeof importScripts === 'function') {
    importScripts('engine.js', 'ai.js');
  }

  var ShaeChess = root.ShaeChess || (root.ShaeChess = {});
  if ((!ShaeChess.Engine || !ShaeChess.AI) && typeof require === 'function') {
    require('./engine.js');
    require('./ai.js');
  }

  function handleWorkerMessage(e) {
    var data = (e && e.data) ? e.data : {};
    var id = data.id;
    var post = (typeof self !== 'undefined' && typeof self.postMessage === 'function')
      ? function (msg) { self.postMessage(msg); }
      : (typeof root.postMessage === 'function' ? function (msg) { root.postMessage(msg); } : null);

    try {
      var Engine = ShaeChess.Engine;
      var AI = ShaeChess.AI;
      var engine;
      var i, m, res;

      if (data.historyMoves && data.historyMoves.length > 0) {
        engine = new Engine(data.startFen || undefined);
        for (i = 0; i < data.historyMoves.length; i++) {
          m = data.historyMoves[i];
          res = engine.makeMove(m);
          if (!res) {
            throw new Error('Illegal history move at index ' + i);
          }
        }
        // If fen is also passed and differs (e.g. truncated history), fall back to direct fen
        if (data.fen && engine.toFen() !== data.fen) {
          engine = new Engine(data.fen);
        }
      } else {
        engine = new Engine(data.fen || undefined);
      }

      var opts = {};
      if (data.difficulty !== undefined) opts.difficulty = data.difficulty;
      if (data.timeLimitMs !== undefined) opts.timeLimitMs = data.timeLimitMs;
      if (data.maxDepth !== undefined) opts.maxDepth = data.maxDepth;
      if (data.useBook !== undefined) opts.useBook = data.useBook;

      var result = AI.findBestMove(engine, opts);
      var response = { id: id, result: result, error: null };
      if (post) post(response);
      return response;
    } catch (err) {
      var errMsg = (err && err.message) ? err.message : String(err);
      var errResponse = { id: id, result: null, error: errMsg };
      if (post) post(errResponse);
      return errResponse;
    }
  }

  if (typeof self !== 'undefined') {
    self.onmessage = handleWorkerMessage;
  }

  ShaeChess.WorkerHandler = handleWorkerMessage;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ShaeChess;
  }
})(typeof self !== 'undefined' ? self : global);
