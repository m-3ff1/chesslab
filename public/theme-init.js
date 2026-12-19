// Applies the stored theme before first paint. Kept as an external file so the
// Content-Security-Policy can forbid inline scripts.
try {
  var t = JSON.parse(localStorage.getItem('chesslab.theme') || 'null');
  var dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
} catch (e) {}
