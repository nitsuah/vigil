export type Theme = 'dark' | 'light';

export const THEME_KEY = 'vigil-theme';

/**
 * Runs in <head> before first paint, so a saved or system light theme never
 * flashes dark. With nothing saved, the page follows the system setting.
 */
export const THEME_SCRIPT = `(function(){
var m=window.matchMedia&&matchMedia('(prefers-color-scheme: light)');
function saved(){var c=document.documentElement.dataset.themeChoice;if(c)return c;try{var t=localStorage.getItem('${THEME_KEY}');return t==='light'||t==='dark'?t:null}catch(e){return null}}
function set(){document.documentElement.dataset.theme=saved()||(m&&m.matches?'light':'dark')}
set();
if(m&&m.addEventListener)m.addEventListener('change',set);
window.addEventListener('storage',set);
})()`;

export function currentTheme(): Theme {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function setTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    try {
        localStorage.setItem(THEME_KEY, theme);
        delete document.documentElement.dataset.themeChoice;
    } catch {
        // Storage can be blocked; the choice then lasts for this page.
        document.documentElement.dataset.themeChoice = theme;
    }
}
