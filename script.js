// Shared by both versions of the site, so every piece below checks that the
// elements it needs actually exist on the page before touching them.

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');


// ── SCROLL LOCK ────────────────────────────────────────────────────────────
// The page can't scroll behind the menu or a modal. One function decides it,
// so closing one thing never unlocks the page while the other is still open.

function syncScrollLock() {
  const menuOpen = document.getElementById('Burg-menu')?.classList.contains('open');
  const modalOpen = document.querySelector('dialog[open]');
  const locked = Boolean(menuOpen || modalOpen);

  document.body.style.overflow = locked ? 'hidden' : '';
  document.documentElement.style.overflow = locked ? 'hidden' : '';
}


// ── MOBILE NAV ─────────────────────────────────────────────────────────────

function setGear(enabled) {
  const gear = document.querySelector('.gear');
  if (!gear) return;
  gear.disabled = !enabled;
  gear.setAttribute('aria-disabled', String(!enabled));
}

function toggleMobile() {
  const menu = document.getElementById('Burg-menu');
  if (!menu) return;

  if (menu.classList.contains('open')) {
    closeMobile();
    return;
  }

  menu.classList.add('open');
  setGear(false);   // settings can't be opened while the menu is open
  document.getElementById('menu-backdrop')?.classList.add('open');
  document.querySelector('.burger')?.setAttribute('aria-expanded', 'true');
  syncScrollLock();
  menu.querySelector('a')?.focus();
}

function closeMobile(returnFocus = false) {
  const menu = document.getElementById('Burg-menu');
  if (!menu || !menu.classList.contains('open')) return;

  const burger = document.querySelector('.burger');
  menu.classList.remove('open');
  setGear(true);
  document.getElementById('menu-backdrop')?.classList.remove('open');
  burger?.setAttribute('aria-expanded', 'false');
  syncScrollLock();
  if (returnFocus) burger?.focus();
}

document.querySelector('.burger')?.addEventListener('click', toggleMobile);
document.getElementById('menu-backdrop')?.addEventListener('click', () => closeMobile());

// Clicking a menu link closes the menu; the link's #section then scrolls the
// page there (smooth scrolling is set in the CSS).
document.getElementById('Burg-menu')?.addEventListener('click', e => {
  if (e.target.closest('a')) closeMobile();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMobile(true);
});


// ── MODALS ─────────────────────────────────────────────────────────────────
// Opening: showModal(), then add .is-open so the CSS transition plays.
// Closing: remove .is-open, wait for the transition to finish, then close().

// How long the dialog's CSS transitions take (longest one), in milliseconds
function transitionTime(el) {
  return Math.max(0, ...getComputedStyle(el).transitionDuration.split(',').map(value => {
    const n = parseFloat(value) || 0;
    return value.trim().endsWith('ms') ? n : n * 1000;
  }));
}

function openModal(dialog) {
  if (!dialog || dialog.open) return;
  if (document.getElementById('Burg-menu')?.classList.contains('open')) return;   // no windows while the menu is open

  // Videos from YouTube etc. only load when the window opens (use data-src in the HTML)
  dialog.querySelectorAll('iframe[data-src]').forEach(frame => {
    if (frame.getAttribute('src') !== frame.dataset.src) {
      frame.setAttribute('src', frame.dataset.src);
    }
  });

  dialog.classList.remove('is-open');
  dialog.showModal();
  syncScrollLock();

  void dialog.offsetWidth;            // let the browser paint the closed look first
  dialog.classList.add('is-open');    // ...then animate to the open look
}

function closeModal(dialog) {
  if (!dialog || !dialog.open || dialog.dataset.closing) return;

  dialog.dataset.closing = 'true';
  dialog.classList.remove('is-open');

  setTimeout(() => {
    delete dialog.dataset.closing;
    if (dialog.open) dialog.close();
  }, transitionTime(dialog));
}

// Open: any element with data-open-modal="modalId"
document.querySelectorAll('[data-open-modal]').forEach(btn => {
  btn.addEventListener('click', () => {
    const modal = document.getElementById(btn.dataset.openModal);
    if (!modal) {
      console.warn('No modal found with id:', btn.dataset.openModal);
      return;
    }
    openModal(modal);
  });
});

// Close: any element with data-close-modal closes the dialog it's inside
document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => closeModal(btn.closest('dialog')));
});

document.querySelectorAll('dialog').forEach(dialog => {
  // Escape key: play the closing animation instead of vanishing instantly
  dialog.addEventListener('cancel', e => {
    e.preventDefault();
    closeModal(dialog);
  });

  // Click on the dark backdrop closes it. Clicks on the dialog's own
  // padding or empty space are inside its box, so they are ignored.
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;

    const box = dialog.getBoundingClientRect();
    const clickedOutside =
      e.clientX < box.left || e.clientX > box.right ||
      e.clientY < box.top  || e.clientY > box.bottom;

    if (clickedOutside) closeModal(dialog);
  });

  // Runs however the dialog closed (button, Escape, backdrop, or code)
  dialog.addEventListener('close', () => {
    dialog.classList.remove('is-open');

    // stop any video that was playing inside it
    dialog.querySelectorAll('video').forEach(video => video.pause());
    dialog.querySelectorAll('iframe[data-src]').forEach(frame => frame.setAttribute('src', 'about:blank'));

    syncScrollLock();
  });
});


// ── BACKGROUND VIDEOS ──────────────────────────────────────────────────────
// Decorative autoplay videos only play while on screen (saves battery and
// data) and never play for people who asked their device for less motion.

const backgroundVideos = document.querySelectorAll('video[autoplay]');
const visibleVideos = new Set();

function updateVideo(video) {
  if (visibleVideos.has(video) && !reducedMotion.matches) {
    video.play().catch(() => {});
  } else {
    video.pause();
  }
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) visibleVideos.add(entry.target);
      else visibleVideos.delete(entry.target);
      updateVideo(entry.target);
    });
  }, { threshold: 0.05 });

  backgroundVideos.forEach(video => observer.observe(video));
} else if (reducedMotion.matches) {
  backgroundVideos.forEach(video => video.pause());
}

reducedMotion.addEventListener('change', () => backgroundVideos.forEach(updateVideo));


// ── MARQUEE (in the Extras section) ────────────────────────────────────────

const track = document.getElementById('track');
const original = track?.querySelector('.track-content');

if (track && original) {
  const speed = 50; // pixels per second

  let position = 0;
  let lastTime = 0;
  let loopWidth = 0;
  let frameId = 0;

  const setupTrack = () => {
    // Keep the original content
    track.innerHTML = '';
    track.appendChild(original);

    const screenWidth = window.innerWidth;
    const contentWidth = original.getBoundingClientRect().width;

    if (contentWidth === 0) return;

    // Enough copies to cover the screen plus one extra
    const copies = Math.ceil(screenWidth / contentWidth) + 2;

    for (let i = 1; i < copies; i++) {
      track.appendChild(original.cloneNode(true));
    }

    loopWidth = contentWidth;

    // Start one copy to the left
    track.style.transform = `translate3d(${-loopWidth + position}px, 0, 0)`;
  };

  const animate = time => {
    if (reducedMotion.matches) {   // stop looping if the person wants less motion
      frameId = 0;
      return;
    }

    if (lastTime !== 0 && loopWidth > 0) {
      // clamp so the text doesn't jump after the tab was in the background
      const delta = Math.min((time - lastTime) / 1000, 0.1);

      position = (position + speed * delta) % loopWidth;
      track.style.transform = `translate3d(${-loopWidth + position}px, 0, 0)`;
    }

    lastTime = time;
    frameId = requestAnimationFrame(animate);
  };

  const start = () => {
    if (frameId || reducedMotion.matches) return;
    lastTime = 0;
    frameId = requestAnimationFrame(animate);
  };

  window.addEventListener('resize', setupTrack);
  reducedMotion.addEventListener('change', start);

  // Measure only after the font has loaded, otherwise the width is wrong
  // and the loop visibly jumps.
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  fontsReady.then(() => {
    setupTrack();
    start();
  });
}


// ── RIPPLE BUTTON (in the Extras section) ──────────────────────────────────

document.querySelectorAll('.ripple').forEach(button => {
  button.addEventListener('click', event => {
    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const circle = document.createElement('span');

    circle.style.width = circle.style.height = size + 'px';
    circle.style.left = event.clientX - rect.left - size / 2 + 'px';
    circle.style.top = event.clientY - rect.top - size / 2 + 'px';

    button.appendChild(circle);
    circle.addEventListener('animationend', () => circle.remove());
  });
});


// ── IMAGES CAN'T BE DRAGGED OUT ────────────────────────────────────────────
// The CSS (img { user-drag: none }) covers most browsers; this covers the rest
// (Firefox) and any image added later. Text can still be
// selected and dragged normally.

document.addEventListener('dragstart', e => {
  if (e.target instanceof HTMLImageElement) e.preventDefault();
});


// ── SETTINGS (dark mode, click sound, custom cursor) ───────────────────────
// Saved in this browser only, under the name "alx-settings". Everything is wrapped
// in try/catch because some browsers block storage (private windows, for example).

const SETTINGS_KEY = 'alx-settings';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

function readSaved() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; }
  catch (e) { return {}; }
}

function writeSaved() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, v: SETTINGS_VERSION })); } catch (e) { /* storage blocked: the choice just won't be remembered */ }
}

const SETTINGS_VERSION = 2;   // bumped when a default changed (sound is now off by default)
const saved = readSaved();
const settings = {
  theme:  saved.theme === 'dark' || saved.theme === 'light' ? saved.theme : (systemDark.matches ? 'dark' : 'light'),
  sound:  saved.v === SETTINGS_VERSION && typeof saved.sound === 'boolean' ? saved.sound : false,
  volume: Number.isFinite(saved.volume) ? Math.min(100, Math.max(0, saved.volume)) : 50,
  cursor: typeof saved.cursor === 'boolean' ? saved.cursor : true,
};

const optDark   = document.getElementById('opt-dark');
const optSound  = document.getElementById('opt-sound');
const optVolume = document.getElementById('opt-volume');
const optVolOut = document.getElementById('opt-volume-out');
const optCursor = document.getElementById('opt-cursor');

function applySettings() {
  document.documentElement.setAttribute('data-theme', settings.theme);
  document.documentElement.classList.toggle('custom-cursor', settings.cursor);

  if (optDark)   optDark.checked = settings.theme === 'dark';
  if (optSound)  optSound.checked = settings.sound;
  if (optCursor) optCursor.checked = settings.cursor;
  if (optVolume) {
    optVolume.value = settings.volume;
    optVolume.disabled = !settings.sound;
    optVolume.closest('.slider-row')?.classList.toggle('is-off', !settings.sound);
    optVolume.setAttribute('aria-valuetext', settings.volume + ' percent');
  }
  if (optVolOut) optVolOut.textContent = settings.volume + '%';
}

optDark?.addEventListener('change',   () => { settings.theme = optDark.checked ? 'dark' : 'light'; applySettings(); writeSaved(); });
optSound?.addEventListener('change',  () => { settings.sound = optSound.checked; applySettings(); writeSaved(); if (settings.sound) playClick(true); });
optCursor?.addEventListener('change', () => { settings.cursor = optCursor.checked; applySettings(); writeSaved(); });

optVolume?.addEventListener('input',  () => { settings.volume = Number(optVolume.value); applySettings(); });
optVolume?.addEventListener('change', () => { writeSaved(); playClick(true); });   // a preview when you let go

document.getElementById('opt-reset')?.addEventListener('click', () => {
  try { localStorage.removeItem(SETTINGS_KEY); } catch (e) {}
  settings.theme  = systemDark.matches ? 'dark' : 'light';
  settings.sound  = false;
  settings.volume = 50;
  settings.cursor = true;
  applySettings();
});

// Until the person picks a theme themselves, follow the device when it changes
systemDark.addEventListener('change', () => {
  if (readSaved().theme) return;
  settings.theme = systemDark.matches ? 'dark' : 'light';
  applySettings();
});

applySettings();


// ── CLICK SOUND ────────────────────────────────────────────────────────────
// Made by the browser (Web Audio), so there is no sound file to host. It plays on
// ANY click or tap anywhere on the page, not only on buttons (buttons get a slightly
// higher note). Browsers only allow sound after the first click, which is exactly
// when this first runs. The volume slider and the on/off switch are in Settings.

let audioContext = null;

function playClick(isControl = false) {
  if (!settings.sound || settings.volume <= 0) return;

  try {
    audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();

    const t = audioContext.currentTime;
    const level = Math.pow(settings.volume / 100, 2) * 0.35;   // squared so the slider feels even
    const pitch = (isControl ? 640 : 440) * (1 + (Math.random() - 0.5) * 0.08);

    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(level, 0.0002), t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    gain.connect(audioContext.destination);

    const tone = audioContext.createOscillator();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(pitch * 1.7, t);
    tone.frequency.exponentialRampToValueAtTime(pitch, t + 0.06);
    tone.connect(gain);
    tone.start(t);
    tone.stop(t + 0.13);
  } catch (e) { /* no audio available: stay silent */ }
}

const CONTROL = 'a, button, summary, label, input, select, textarea, [role="button"]';

// mouse, finger or pen
document.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  playClick(Boolean(e.target.closest?.(CONTROL)));

  // a small ring pops where you click (mouse only, and only with the custom cursor on)
  if (e.pointerType === 'mouse' && settings.cursor && !reducedMotion.matches) {
    const ring = document.createElement('span');
    ring.className = 'click-ring';
    ring.style.left = e.clientX + 'px';
    ring.style.top = e.clientY + 'px';
    document.body.appendChild(ring);
    ring.addEventListener('animationend', () => ring.remove());
  }
}, true);

// keyboard presses on buttons and links (Enter or Space) count as clicks with no pointer
document.addEventListener('click', e => {
  if (e.detail === 0 && e.target.closest?.(CONTROL)) playClick(true);
}, true);


// ── PROGRESS BAR ───────────────────────────────────────────────────────────
// Change data-progress="10" in the HTML (0 to 100). The bar fills the first time
// it scrolls into view, and the number counts up with it.

document.querySelectorAll('.progress[data-progress]').forEach(bar => {
  const value = Math.min(100, Math.max(0, Number(bar.dataset.progress) || 0));
  const fill = bar.querySelector('.progress-fill');
  const label = bar.querySelector('.progress-text');

  bar.setAttribute('aria-valuenow', value);
  bar.setAttribute('aria-valuetext', value + ' percent');

  const show = n => { if (label) label.textContent = Math.round(n) + '%'; };

  const finish = () => { fill?.style.setProperty('--p', value); show(value); };
  const play = () => {
    fill?.style.setProperty('--p', value);       // the CSS transition draws the fill
    const start = performance.now(), duration = 1600;
    const step = now => {
      const k = Math.min(1, (now - start) / duration);
      show(value * (1 - Math.pow(1 - k, 3)));    // same easing feel as the bar
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  show(0);

  if (reducedMotion.matches || !('IntersectionObserver' in window)) {
    finish();
    return;
  }

  const watcher = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      watcher.disconnect();
      play();
    }
  }, { threshold: 0.4 });
  watcher.observe(bar);
});
