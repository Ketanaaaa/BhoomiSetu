// Purely cosmetic entrance animation for the public header and hero
// login/register screens - loaded from a CDN (same pattern as Leaflet
// above), so it needs internet access to load; if it fails to load or
// the person has "reduce motion" set, the page still works exactly the
// same, just without the fade/slide-in.
import { animate, stagger } from "https://cdn.jsdelivr.net/npm/motion@11/+esm";

if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  animate('.util-bar, .main-header', { opacity: [0, 1], y: [-12, 0] }, { duration: 0.4, easing: 'ease-out' });
  const animatedScreens = new WeakSet();
  const animateScreen = screen => {
    if (screen.style.display === 'none' || animatedScreens.has(screen)) return;
    animatedScreens.add(screen);
    animate(screen.querySelectorAll('.hero-text h1, .hero-text p'), { opacity: [0, 1], y: [16, 0] }, { delay: stagger(0.08), duration: 0.5, easing: 'ease-out' });
    animate(screen.querySelector('.hero-card'), { opacity: [0, 1], scale: [0.96, 1] }, { delay: 0.3, duration: 0.45, easing: 'ease-out' });
  };
  document.querySelectorAll('.hero').forEach(animateScreen);
  new MutationObserver(() => document.querySelectorAll('.hero').forEach(animateScreen)).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['style'] });
}
