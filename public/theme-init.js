// Applies the stored theme before first paint. Kept as an external file so the
// Content-Security-Policy can forbid inline scripts.
try {
  var t = JSON.parse(localStorage.getItem('chesslab.theme') || 'null');
  // No stored choice, or the old default 'system' before settings load: start in Arcade.
  var arcade = t === null || t === 'arcade';
  var dark = arcade || t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.classList.toggle('arcade', arcade);
} catch (e) {}
