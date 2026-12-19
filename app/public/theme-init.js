/* 31 AI快诊 · 首屏主题写入：优先读取本机已保存的选择，否则跟随系统偏好。只改外观。
 * data-theme 给旧脚本，.dark 给 Tailwind 的 dark 变体。 */
(function () {
  try {
    var t = localStorage.getItem('aikuaizhen-theme');
    if (t !== 'light' && t !== 'dark') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var el = document.documentElement;
    el.dataset.theme = t;
    el.classList.toggle('dark', t === 'dark');
  } catch (e) {}
})();
