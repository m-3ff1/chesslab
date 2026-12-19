# Security policy

ChessLab runs entirely in the browser and has no server, so most issues are
about handling untrusted input: PGN files, backup archives, Markdown notes and
responses from Lichess, Chess.com or the tablebase.

Please report vulnerabilities privately through GitHub's "Report a
vulnerability" (Security tab) rather than in a public issue. Include a minimal
file or steps that reproduce the problem.

What is in scope:

* Script execution from imported content (PGN, backups, notes)
* Data leaving the device without a user action
* Resource exhaustion from crafted files beyond the documented limits
* Ways to make a backup restore destroy data without the explicit Replace option

Defences in place are described in ARCHITECTURE.md (Security).
