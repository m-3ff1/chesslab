# Privacy

ChessLab has no backend. It does not collect, transmit or sell personal data.

**Stored on your device:** games, reviews, analyses, repertoires, studies,
notes, puzzle attempts, training history and settings, in IndexedDB for the
site's origin. A small theme preference and panel sizes are kept in
localStorage.

**Network requests,** only when you use the feature:

| Feature | Host | Data sent |
|---|---|---|
| Import from Lichess, rating history | lichess.org | the username you entered |
| Import from Chess.com | api.chess.com | the username you entered |
| Endgame lab (≤ 7 pieces) | tablebase.lichess.ovh | the position (FEN) |
| Explorer, "Lichess database" tab | explorer.lichess.ovh | the position (FEN) |

Requests are made without cookies or referrer. Static files (the app, the
engine, puzzle packs, opening names) come from the site hosting ChessLab;
GitHub Pages may keep standard server logs as described in GitHub's own
privacy statement.

**No** analytics, telemetry, advertising, fingerprinting or third-party
scripts. The Content-Security-Policy in `index.html` restricts outgoing
connections to the hosts above.

**Limits:** browser storage can be cleared by you, by the browser under
storage pressure, or in private-browsing mode. ChessLab asks the browser for
persistent storage and shows whether it was granted (Settings → Storage).
Keep backups.
