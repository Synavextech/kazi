import { create } from 'zustand';

function getInitialTheme() {
  try {
    return localStorage.getItem('hiremetoday_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export const useThemeStore = create((set) => ({
  theme: getInitialTheme(),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem('hiremetoday_theme', next);
      } catch {}
      return { theme: next };
    }),
  setTheme: (next) => {
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem('hiremetoday_theme', next);
    } catch {}
    set({ theme: next });
  }
}));
