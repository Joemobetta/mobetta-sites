/* Mobetta Sites — page motion and code-drawn art.
   Plain vanilla JS. Every effect respects prefers-reduced-motion. */
(function () {
  'use strict';

  var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = function () { return !!(motionQuery && motionQuery.matches); };
  var onMotionChange = function (fn) {
    if (!motionQuery) return;
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', fn);
    else if (motionQuery.addListener) motionQuery.addListener(fn);
  };

  /* ---------------------------------------------------------------
     1. Block text art hero: pixel letters drawn from a 5x7 grid
     --------------------------------------------------------------- */
  var GLYPHS = {
    '$': ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
    '5': ['#####', '#....', '#....', '####.', '....#', '....#', '####.'],
    '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
    '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
    '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...']
  };

  function renderPixelArt(root) {
    var word = (root.getAttribute('data-pixel-word') || '$500').toUpperCase();
    var accent = parseInt(root.getAttribute('data-pixel-accent') || '-1', 10);
    var rows = [];
    var i, r;

    var cols = [];
    for (i = 0; i < word.length; i += 1) {
      var glyph = GLYPHS[word.charAt(i)];
      if (glyph) cols.push({ rows: glyph, accent: i === accent });
    }
    if (!cols.length) return;

    var height = 7;
    for (r = 0; r < height; r += 1) {
      var rowEl = document.createElement('div');
      rowEl.className = 'pixel-row';
      var cellIndex = 0;
      cols.forEach(function (col, colIdx) {
        if (colIdx > 0) {
          var gap = document.createElement('span');
          gap.className = 'pixel-cell pixel-cell--off';
          rowEl.appendChild(gap);
        }
        var line = col.rows[r] || '';
        for (var c = 0; c < 5; c += 1) {
          var cell = document.createElement('span');
          var on = line.charAt(c) === '#';
          cell.className = 'pixel-cell ' + (on ? (col.accent ? 'pixel-cell--peach' : 'pixel-cell--on') : 'pixel-cell--off');
          if (on) {
            cell.style.setProperty('--i', String(cellIndex));
            cellIndex += 1;
          }
          rowEl.appendChild(cell);
        }
      });
      rows.push(rowEl);
    }

    root.textContent = '';
    rows.forEach(function (rowEl) { root.appendChild(rowEl); });
  }

  Array.prototype.slice.call(document.querySelectorAll('[data-pixel-word]')).forEach(renderPixelArt);

  /* ---------------------------------------------------------------
     2. MoBetta Effect: Text Scramble (hero headline)
     Adapted from MoBetta Effects effects/text-scramble
     --------------------------------------------------------------- */
  (function textScramble() {
    var roots = Array.prototype.slice.call(document.querySelectorAll('[data-scr]'));
    var glyphs = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@?/+=';

    roots.forEach(function (root) {
      var lines = Array.prototype.slice.call(root.querySelectorAll('.scr-line'));
      if (!lines.length) return;

      var items = [];
      lines.forEach(function (line) {
        var text = (line.textContent || '').trim();
        line.textContent = '';
        line.setAttribute('aria-hidden', 'true');
        var word = null;
        Array.from(text).forEach(function (char) {
          if (char === ' ') {
            word = null;
            line.appendChild(document.createTextNode(' '));
            return;
          }
          if (!word) {
            word = document.createElement('span');
            word.className = 'scr-word';
            word.style.display = 'inline-block';
            line.appendChild(word);
          }
          var span = document.createElement('span');
          span.className = 'scr-char';
          span.textContent = char;
          word.appendChild(span);
          items.push({ el: span, char: char });
        });
      });

      function lockAll() {
        items.forEach(function (item) {
          item.el.textContent = item.char;
          item.el.classList.add('is-locked');
        });
      }

      if (reduce()) { lockAll(); return; }

      var running = false;
      var duration = 1250;

      function run() {
        if (running || reduce()) return;
        running = true;
        items.forEach(function (item) { item.el.classList.remove('is-locked'); });
        var start = performance.now();
        var step = duration / Math.max(1, items.length + 3);

        function frame(now) {
          var elapsed = now - start;
          var frameStep = Math.floor(elapsed / 55);
          items.forEach(function (item, i) {
            if (elapsed >= i * step + step * 0.6) {
              item.el.textContent = item.char;
              item.el.classList.add('is-locked');
            } else {
              var seed = (i + 1) * 17 + frameStep * 13;
              item.el.textContent = glyphs[(seed * 7 + i * 3) % glyphs.length];
            }
          });
          if (elapsed < duration + step) {
            window.requestAnimationFrame(frame);
          } else {
            running = false;
            lockAll();
          }
        }
        window.requestAnimationFrame(frame);
      }

      root.addEventListener('pointerenter', run);

      if ('IntersectionObserver' in window) {
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              run();
              observer.disconnect();
            }
          });
        }, { threshold: 0.4 });
        observer.observe(root);
      } else {
        run();
      }
    });
  })();

  /* ---------------------------------------------------------------
     3. MoBetta Effect: Rolling Odometer (stats strip)
     Adapted from MoBetta Effects effects/odometer
     --------------------------------------------------------------- */
  (function odometer() {
    var strips = Array.prototype.slice.call(document.querySelectorAll('[data-odometer-strip]'));
    strips.forEach(function (strip) {
      var values = Array.prototype.slice.call(strip.querySelectorAll('[data-odometer]'));
      if (!values.length) return;
      var reels = [];

      values.forEach(function (el, statIndex) {
        var raw = parseInt(el.getAttribute('data-odometer'), 10);
        if (isNaN(raw) || raw < 0) raw = 0;
        var prefix = el.getAttribute('data-prefix') || '';
        var suffix = el.getAttribute('data-suffix') || '';
        var label = el.getAttribute('aria-label') || (prefix + raw + suffix);
        var digits = String(raw).split('');

        el.textContent = '';
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', label);

        if (prefix) {
          var pre = document.createElement('span');
          pre.className = 'fx-od__suffix';
          pre.textContent = prefix;
          pre.setAttribute('aria-hidden', 'true');
          el.appendChild(pre);
        }

        var wrap = document.createElement('span');
        wrap.className = 'fx-od__digits';
        wrap.setAttribute('aria-hidden', 'true');
        el.appendChild(wrap);

        digits.forEach(function (digitChar, digitIndex) {
          var place = digits.length - 1 - digitIndex;
          var finalDigit = parseInt(digitChar, 10);
          var spins = Math.max(1, 4 - place);
          var finalPos = spins * 10 + finalDigit;

          var windowEl = document.createElement('span');
          windowEl.className = 'fx-od__digit';
          var reel = document.createElement('span');
          reel.className = 'fx-od__reel';

          for (var n = 0; n <= finalPos + 9; n += 1) {
            var cell = document.createElement('span');
            cell.textContent = String(n % 10);
            reel.appendChild(cell);
          }

          windowEl.appendChild(reel);
          wrap.appendChild(windowEl);
          reels.push({ el: reel, finalPos: finalPos, delay: statIndex * 140 + place * 35, duration: 1650 + statIndex * 130 + place * 55 });
        });

        if (suffix) {
          var suf = document.createElement('span');
          suf.className = 'fx-od__suffix';
          suf.textContent = suffix;
          suf.setAttribute('aria-hidden', 'true');
          el.appendChild(suf);
        }
      });

      function setFinal() {
        reels.forEach(function (reel) {
          reel.el.style.transform = 'translate3d(0,' + (-reel.finalPos) + 'em,0)';
        });
      }

      if (reduce()) { setFinal(); return; }

      var started = false;
      var finished = false;

      function paint(elapsed) {
        reels.forEach(function (reel) {
          var p = Math.min(1, Math.max(0, (elapsed - reel.delay) / reel.duration));
          var eased = 1 - Math.pow(1 - p, 3);
          reel.el.style.transform = 'translate3d(0,' + (-eased * reel.finalPos).toFixed(3) + 'em,0)';
        });
      }

      function play() {
        if (started) return;
        started = true;
        reels.forEach(function (reel) { reel.el.style.transform = 'translate3d(0,0,0)'; });
        var start = null;
        var maxEnd = 0;
        reels.forEach(function (reel) { maxEnd = Math.max(maxEnd, reel.delay + reel.duration); });

        function frame(now) {
          if (start === null) start = now;
          paint(now - start);
          if (now - start < maxEnd) {
            window.requestAnimationFrame(frame);
          } else {
            setFinal();
            finished = true;
          }
        }
        window.requestAnimationFrame(frame);
      }

      onMotionChange(function () {
        if (reduce()) { setFinal(); finished = true; }
        else if (!started) { play(); }
      });

      if ('IntersectionObserver' in window) {
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting && !finished) {
              play();
              observer.disconnect();
            }
          });
        }, { threshold: 0.3 });
        observer.observe(strip);
      } else {
        play();
      }
    });
  })();

  /* ---------------------------------------------------------------
     4. MoBetta Effect: Orbit Badges (price core)
     Adapted from MoBetta Effects effects/orbit-badges
     --------------------------------------------------------------- */
  (function orbitBadges() {
    var roots = Array.prototype.slice.call(document.querySelectorAll('[data-fx-ob]'));
    roots.forEach(function (root) {
      var outer = root.querySelector('.fx-ob__ring--outer');
      var inner = root.querySelector('.fx-ob__ring--inner');
      if (!outer || !inner) return;

      var outerDeg = 0;
      var innerDeg = 0;
      var last = 0;
      var rafId = 0;
      var paused = false;
      var visible = true;

      function frame(now) {
        rafId = 0;
        if (reduce() || paused || !visible || document.hidden) return;
        var dt = Math.min(48, Math.max(0, now - last));
        last = now;
        outerDeg = (outerDeg + dt * 0.007) % 360;
        innerDeg = (innerDeg - dt * 0.011) % 360;
        outer.style.setProperty('--rot', outerDeg.toFixed(2) + 'deg');
        inner.style.setProperty('--rot', innerDeg.toFixed(2) + 'deg');
        rafId = window.requestAnimationFrame(frame);
      }

      function start() {
        if (rafId || reduce() || paused || !visible || document.hidden) return;
        last = performance.now();
        rafId = window.requestAnimationFrame(frame);
      }

      root.addEventListener('pointerenter', function () { paused = true; });
      root.addEventListener('pointerleave', function () { paused = false; start(); });
      root.addEventListener('focusin', function () { paused = true; });
      root.addEventListener('focusout', function () { paused = false; start(); });
      document.addEventListener('visibilitychange', function () { if (!document.hidden) start(); });
      onMotionChange(function () { if (!reduce()) start(); });

      if ('IntersectionObserver' in window) {
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) { visible = entry.isIntersecting; });
          if (visible) start();
        }, { threshold: 0.05 });
        observer.observe(root);
      } else {
        start();
      }
    });
  })();

  /* ---------------------------------------------------------------
     5. MoBetta Effect: Spotlight Cards (example cards)
     Adapted from MoBetta Effects effects/spotlight-cards
     --------------------------------------------------------------- */
  Array.prototype.slice.call(document.querySelectorAll('[data-spotlight-card]')).forEach(function (card) {
    function light(event) {
      var rect = card.getBoundingClientRect();
      var x = ((event.clientX - rect.left) / rect.width) * 100;
      var y = ((event.clientY - rect.top) / rect.height) * 100;
      card.style.setProperty('--x', Math.max(0, Math.min(100, x)).toFixed(1) + '%');
      card.style.setProperty('--y', Math.max(0, Math.min(100, y)).toFixed(1) + '%');
      card.style.setProperty('--spot', '1');
    }
    function off() { card.style.setProperty('--spot', '0'); }
    card.addEventListener('pointermove', light);
    card.addEventListener('pointerenter', light);
    card.addEventListener('pointerleave', off);
    card.addEventListener('focusin', function () {
      card.style.setProperty('--x', '50%');
      card.style.setProperty('--y', '28%');
      card.style.setProperty('--spot', '1');
    });
    card.addEventListener('focusout', off);
  });

  /* ---------------------------------------------------------------
     6. Section reveal
     --------------------------------------------------------------- */
  (function reveal() {
    var items = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
    if (!items.length) return;
    if (reduce() || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el) { observer.observe(el); });
  })();

  /* ---------------------------------------------------------------
     7. Pixel creature companion
     --------------------------------------------------------------- */
  (function buddy() {
    var root = document.getElementById('buddy');
    var body = document.getElementById('buddyBody');
    var bubble = document.getElementById('buddyBubble');
    var closeBtn = document.getElementById('buddyClose');
    if (!root || !body || !bubble || !closeBtn) return;

    var MAP = [
      '....ll....',
      '...llll...',
      '..llllll..',
      '.llkllkll.',
      '.llkllkll.',
      '.llllllll.',
      '.pllllllp.',
      '..llllll..',
      '...l..l...',
      '..ll..ll..'
    ];
    var CLASS = { l: 'l', d: 'd', k: 'k', w: 'w', p: 'p', e: 'e' };

    MAP.forEach(function (row) {
      var rowEl = document.createElement('span');
      rowEl.className = 'buddy__row';
      rowEl.setAttribute('aria-hidden', 'true');
      Array.from(row).forEach(function (ch) {
        var px = document.createElement('span');
        px.className = 'buddy__px buddy__px--' + (CLASS[ch] || 'e');
        rowEl.appendChild(px);
      });
      body.appendChild(rowEl);
    });

    var TIPS = [
      'Pay only if you <b>like it.</b>',
      '<b>$500</b> flat. No monthly fees.',
      'Live in <b>3 days</b> or less.',
      'You own the domain, files, and content.',
      'See your real site <b>before</b> you pay.',
      'Not live in 7 days of approval? <b>Full refund.</b>'
    ];
    var tipIndex = 0;
    var timer = 0;
    var blinkTimer = 0;

    function showTip(i) {
      tipIndex = (i + TIPS.length) % TIPS.length;
      bubble.innerHTML = TIPS[tipIndex];
    }

    body.addEventListener('click', function () {
      showTip(tipIndex + 1);
      if (!reduce()) restartTips();
    });

    function stopAll() {
      window.clearInterval(timer);
      window.clearTimeout(blinkTimer);
      timer = 0;
      blinkTimer = 0;
    }

    function restartTips() {
      window.clearInterval(timer);
      timer = window.setInterval(function () { showTip(tipIndex + 1); }, 5200);
    }

    function scheduleBlink() {
      blinkTimer = window.setTimeout(function () {
        if (reduce()) return;
        body.classList.add('is-blinking');
        window.setTimeout(function () { body.classList.remove('is-blinking'); }, 180);
        scheduleBlink();
      }, 2600 + Math.random() * 3600);
    }

    closeBtn.addEventListener('click', function () {
      stopAll();
      root.hidden = true;
      document.body.classList.add('buddy-dismissed');
    });
    closeBtn.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { stopAll(); root.hidden = true; }
    });

    window.setTimeout(function () { root.classList.add('is-ready'); }, 900);

    if (reduce()) {
      showTip(0);
    } else {
      showTip(0);
      restartTips();
      scheduleBlink();
      onMotionChange(function () {
        if (reduce()) { stopAll(); showTip(0); }
        else { restartTips(); scheduleBlink(); }
      });
    }
  })();
})();
