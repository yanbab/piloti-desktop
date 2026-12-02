// Theme toggle: follows the system until the visitor picks one (kept in localStorage).
(function () {
  var root = document.documentElement;
  var shot = document.getElementById("shot");
  var mq = window.matchMedia("(prefers-color-scheme: dark)");
  function isDark() {
    var t = root.getAttribute("data-theme");
    return t ? t === "dark" : mq.matches;
  }
  function sync() {
    if (shot) shot.src = isDark() ? shot.dataset.dark : shot.dataset.light;
  }
  document.getElementById("theme").addEventListener("click", function () {
    var next = isDark() ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("piloti-theme", next); } catch (e) {}
    sync();
  });
  mq.addEventListener("change", sync);
  sync();
})();
