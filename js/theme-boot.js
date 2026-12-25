// Runs before first paint so the saved theme and text size apply without a flash.
(function () {
  var theme = 'auto';
  var size = 'm';
  try {
    var saved = JSON.parse(localStorage.getItem('decode.state.v1') || 'null');
    if (saved && saved.settings) {
      theme = saved.settings.theme || theme;
      size = saved.settings.textSize || size;
    }
  } catch (e) {
    /* first run or unreadable storage: keep the defaults */
  }
  var dark = theme === 'dark' || (theme !== 'light' && !(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches));
  var root = document.documentElement;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-ts', size);
})();
