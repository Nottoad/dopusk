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
  const restore = () => {
    try {
      const saved = localStorage.getItem(key);
      mode = saved === "light" || saved === "dark" ? saved : "system";
    } catch {}
    apply(mode);
  };
  restore();

  document.addEventListener("DOMContentLoaded", () => {
    const select = document.getElementById("site-theme");
    window.addEventListener("pageshow", () => {
      restore();
      if (select) select.value = mode;
    });
    if (!select) return;
    select.value = mode;
    select.addEventListener("change", () => {
      mode = select.value;
      apply(mode);
      try {
        if (mode === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, mode);
      } catch {}
    });
    select.hidden = false;
  });
})();`;
