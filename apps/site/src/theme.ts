export const themeScript = `(() => {
  const key = "dopusk.site.theme";
  const root = document.documentElement;
  const colorScheme = document.querySelector('meta[name="color-scheme"]');
  const apply = (mode) => {
    root.classList.toggle("dark", mode === "dark");
    if (mode === "system") delete root.dataset.siteTheme;
    else root.dataset.siteTheme = mode;
    colorScheme.content = mode === "system" ? "light dark" : mode;
  };

  let mode = "system";
  try {
    const saved = localStorage.getItem(key);
    if (saved === "light" || saved === "dark") mode = saved;
  } catch {}
  apply(mode);

  document.addEventListener("DOMContentLoaded", () => {
    const select = document.getElementById("site-theme");
    if (!select) return;
    select.value = mode;
    select.addEventListener("change", () => {
      const next = select.value;
      apply(next);
      try {
        if (next === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, next);
      } catch {}
    });
    select.hidden = false;
  });
})();`;
