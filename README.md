# Shae Chess

A tactile, offline-ready chess game built specifically for **iPhone 5s (iOS 12.5.8 Safari)** and modern browsers alike.

## Highlights

- **iOS 12.5.8 Safari First**: Pure ES5 JavaScript (no optional chaining, nullish coalescing, class fields, `PointerEvent`, or regex lookbehind) and WebKit-12-safe CSS (no flexbox `gap`, `aspect-ratio`, `dvh`, or `:is()`).
- **Offline PWA**: Service Worker precaching + Apple Web App meta tags so you can Add to Home Screen and play in Airplane Mode.
- **Real Chess Engine & AI**: Full FIDE rules (castling, en passant, promotion, 50-move rule, threefold repetition, insufficient material, SAN & FEN/PGN) paired with an alpha-beta + quiescence + Zobrist transposition table + tapered evaluation AI running in a Web Worker.
- **Tactile Physics & Sound**: 60fps finger drag-and-drop with hover lift, spring-eased snap/slide animations, capture particle bursts, and synthesized Web Audio wooden sound effects.

## Local Development & Testing

```bash
npm test
npm run check:ios12
```

Serve locally with any static server:

```bash
python3 -m http.server 8080
```
