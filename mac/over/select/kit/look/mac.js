/*
 * On a Mac (30 December 2026: "put a version on GitHub that works on MacBook"): what every page of Select does there that it does not do on Windows.
 * It comes after dress.js in /dress.js, so it is on Select's own page and on every app's, in the app and in a Mac's browser alike; anywhere else it
 * stops at its first line.
 *   - the window's three buttons stand at the top left there: <html> says so (on-mac, mac-lights), and look.css makes room for them;
 *   - the keys are named as a Mac names them, ⌘ for Ctrl, ⌥ for Alt, ⇧ for Shift (the pages answer to ⌘ already). Never in what is being written;
 *   - a MacBook has no Delete key: its delete is Backspace to a page. Where nobody is typing and no page takes that, it does what Delete does.
 */
(function () {
  'use strict';
  if (!/Mac/.test(navigator.platform || '')) return;
  var root = document.documentElement;

  /* the window's buttons, in the app: gone while Select has the whole screen */
  if (window.selectApp && window.selectApp.v2 && window.top === window) {
    root.classList.add('on-mac');
    var over = navigator.windowControlsOverlay;
    var full = matchMedia('(display-mode: fullscreen)');
    var lights = function () {
      root.classList.toggle('mac-lights', over ? over.visible : !full.matches);
    };
    lights();
    if (over) over.addEventListener('geometrychange', lights);
    full.addEventListener('change', lights);
    addEventListener('resize', lights);
  }

  /* the keys' names */
  var GAP = '(?:\\s?\\+\\s?|\\s)';
  var END = '(?![\\p{L}\\p{N}])';
  var rule = function (what, by) {
    return [new RegExp(what, 'gu'), by];
  };
  var RULES = [
    rule('\\bCtrl' + GAP + 'Alt' + GAP + 'Space' + END, '⇧⌘Space'),
    /* ⌘H puts a program out of sight on a Mac: the other key, which the pages answer to as well */
    rule('\\bCtrl' + GAP + 'H' + END, '⌃H'),
    rule('\\bCtrl' + GAP + 'Alt' + GAP + '(?=\\S)', '⌥⌘'),
    rule('\\bCtrl' + GAP + 'Shift' + GAP + '(?=\\S)', '⇧⌘'),
    rule('\\bCtrl' + GAP + '(?=(?:[A-Z0-9\\\\↵←→↑↓/.,;]|Enter|Space|End|Home|Up|Down)' + END + ')', '⌘'),
    rule('\\bCtrl\\b', '⌘'),
    rule('\\bAlt' + GAP + '(?=(?:[A-Z0-9←→↑↓]|Enter|Home|End|Up|Down|Left|Right)' + END + ')', '⌥'),
    rule('\\bAlt\\b(?= (?:and|with|held)\\b)', '⌥'),
    rule('\\bShift' + GAP + '(?=(?:[↵⏎←→↑↓]|Enter)' + END + ')', '⇧'),
    rule('^F11$', '⌃⌘F'),
    rule('\\(F11\\)', '(⌃⌘F)'),
  ];
  var HAS = /\b(?:Ctrl|Alt|Shift|F11)\b/;
  /* a whole part at once: its words stand against each other there ("SearchCtrl K"), so no edges are asked for */
  var MAY = /Ctrl|Alt|Shift|F11/;
  var NAMES = ['title', 'aria-label', 'placeholder'];
  var NAMED = NAMES.map(function (a) {
    return ['Ctrl', 'Alt', 'Shift', 'F11']
      .map(function (k) {
        return '[' + a + '*="' + k + '"]';
      })
      .join(',');
  }).join(',');
  /* where somebody writes, and what is not words at all */
  var WRITTEN =
    'textarea, [contenteditable=""], [contenteditable="true"], .ProseMirror, script, style, pre, code';
  function said(s) {
    for (var i = 0; i < RULES.length; i++) s = s.replace(RULES[i][0], RULES[i][1]);
    return s;
  }
  /* a key by itself, on a cap of its own */
  var CAP = { Alt: '⌥', Shift: '⇧', Del: '⌫', Delete: '⌫' };
  function words(t) {
    var up = t.parentElement;
    if (!up) return;
    if (up.nodeName === 'KBD' && CAP[t.data.trim()]) return void (t.data = CAP[t.data.trim()]);
    if (!HAS.test(t.data) || up.closest(WRITTEN)) return;
    var n = said(t.data);
    if (n !== t.data) t.data = n;
  }
  function name(el) {
    for (var i = 0; i < NAMES.length; i++) {
      var s = el.getAttribute(NAMES[i]);
      if (!s || !HAS.test(s)) continue;
      var n = said(s);
      if (n !== s) el.setAttribute(NAMES[i], n);
    }
  }
  function part(x) {
    if (x.nodeType === 3) return words(x);
    if (x.nodeType !== 1) return;
    if (x.matches(NAMED)) name(x);
    var named = x.querySelectorAll(NAMED);
    for (var i = 0; i < named.length; i++) name(named[i]);
    if (!MAY.test(x.textContent) && x.nodeName !== 'KBD' && !x.querySelector('kbd')) return;
    var walk = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) words(walk.currentNode);
  }
  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type === 'characterData') words(m.target);
      else if (m.type === 'attributes') name(m.target);
      else for (var k = 0; k < m.addedNodes.length; k++) part(m.addedNodes[k]);
    }
  }).observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: NAMES,
  });

  /* the delete key */
  var TYPING =
    'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]), textarea, select, [contenteditable=""], [contenteditable="true"], .ProseMirror';
  addEventListener('keydown', function (e) {
    if (e.key !== 'Backspace' || !e.isTrusted || e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var at = e.target;
    if (at && at.closest && at.closest(TYPING)) return;
    var d = new KeyboardEvent('keydown', {
      key: 'Delete',
      code: 'Delete',
      shiftKey: e.shiftKey,
      bubbles: true,
      cancelable: true,
    });
    (at || document).dispatchEvent(d);
    if (d.defaultPrevented) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });
})();
