// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Lottie Effects Helper
   ========================================================================== */
window.LottieEffects = {
    map: {
        'payment-success': '/effects/payment-success.json',
        '404-lost-in-bay': '/effects/404-lost-in-bay.json',
        'login-welcome': '/effects/login-welcome.json',
        'searching-cruise': '/effects/searching-cruise.json',
        'empty-trips': '/effects/empty-trips.json',
        'special-offer': '/effects/special-offer.json'
    },
    _lottiePromise: null,

    ensureLottieLoaded: function() {
        if (typeof lottie !== 'undefined') return Promise.resolve();
        if (this._lottiePromise) return this._lottiePromise;

        this._lottiePromise = new Promise((resolve, reject) => {
            const existing = document.querySelector('script[src*="/js/lottie.min.js"]');
            if (existing) {
                existing.addEventListener('load', () => resolve(), { once: true });
                existing.addEventListener('error', () => reject(new Error('Failed to load lottie.min.js')), { once: true });
                return;
            }
            const s = document.createElement('script');
            s.src = '/js/lottie.min.js';
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('Failed to load lottie.min.js'));
            document.head.appendChild(s);
        }).catch(err => {
            this._lottiePromise = null;
            console.warn('Lottie load notice:', err);
        });
        return this._lottiePromise;
    },

    play: function(containerIdOrEl, effectName, options = {}) {
        const el = typeof containerIdOrEl === 'string' ? document.getElementById(containerIdOrEl) : containerIdOrEl;
        if (!el) return null;

        const path = this.map[effectName] || effectName;
        const mount = () => {
            if (typeof lottie === 'undefined') return null;
            el.innerHTML = '';
            return lottie.loadAnimation({
                container: el,
                renderer: 'svg',
                loop: options.loop !== false,
                autoplay: options.autoplay !== false,
                path: path,
                ...options
            });
        };

        if (typeof lottie !== 'undefined') {
            return mount();
        }

        this.ensureLottieLoaded().then(mount);
        return null;
    },

    initAuto: function() {
        const targets = document.querySelectorAll('[data-lottie]');
        if (!targets.length) return;

        this.ensureLottieLoaded().then(() => {
            targets.forEach(el => {
                if (el.dataset.lottieLoaded) return;
                const effectName = el.getAttribute('data-lottie');
                if (effectName) {
                    el.dataset.lottieLoaded = 'true';
                    window.LottieEffects.play(el, effectName);
                }
            });
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.LottieEffects.initAuto();
});

