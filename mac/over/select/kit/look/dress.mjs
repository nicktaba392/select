/*
 * /dress.js: the script that gives the boxes their tones and the heads their logos (dress.js), and the one that shows an empty page as it will be
 * (ghost.js), with their lists put in, and what a Mac does its own way (mac.js). Select's server sends it
 * to its own page and to every app's (scripts/serve.mjs), and the offline copy keeps it (scripts/build-sw.mjs).
 */
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS } from '../../shell/registry.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, 'dress.js');
const GHOST = join(here, 'ghost.js');
const MAC = join(here, 'mac.js');
export const GHOSTS = join(here, '..', 'ghosts');
const LISTS = ['list.json', 'own.json'].map((f) => join(here, 'tones', f));
/** An app's name as dress.js reads a head: letters alone, small. */
const plain = (s) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, ' ')
    .trim();
export const logos = Object.fromEntries(APPS.map((a) => [plain(a.name), a.id]));
/*
 * Heads that name what another app keeps ("Sleep" on Today, "Last night" in Body): that app's logo too, the person's own set (29 December 2026).
 * `page:journal` is one of Select's own tiles.
 */
export const HEADS = {
  select: {
    'the plan': 'calendar/calendar-select',
    'top three': 'tool/plan',
    'the list': 'tool/plan',
    goals: 'tool/plan',
    tomorrow: 'calendar/calendar-select',
    water: 'body/diet',
    food: 'body/diet',
    supplements: 'body/diet',
    weight: 'body/body-select',
    sleep: 'body/sleep',
    move: 'body/exercise-select',
    training: 'body/exercise-select',
    habits: 'tool/habits',
    'days in a row': 'tool/habits',
    'how are you': 'page:journal',
    'one line for today': 'page:journal',
    'clear your mind': 'page:notes',
    reading: 'mind/books',
    'carry on': 'mind/mind-select',
    'to recall': 'mind/mind-select',
    money: 'finance/finance',
    people: 'network/network-select',
    'the year in squares': 'page:year',
    log: 'page:upcoming',
    posts: 'work/presence',
    'the hunt': 'work/career',
    prayers: 'spiritual/spiritual-select',
    'the week': 'page:week',
  },
  'body/body-select': {
    tonight: 'body/sleep',
    'last night': 'body/sleep',
    'food and water': 'body/diet',
    training: 'body/exercise-select',
  },
  'body/diet': { tomorrow: 'calendar/calendar-select' },
  'tool/plan': { habits: 'tool/habits', 'the hours': 'calendar/calendar-select' },
  'calendar/calendar-select': {
    'to do': 'tool/plan',
    habits: 'tool/habits',
    'in your words': 'page:journal',
    'top priorities': 'tool/plan',
  },
  'mind/mind-select': { notebook: 'page:notes' },
  'finance/finance': { goals: 'tool/plan' },
};
let kept = null;
let at = '';

/** Which box has which tone: composed for every page (list.json, v4/tools/tones.mjs), and what was chosen by hand over it (own.json). */
export function tones() {
  const [list, own] = LISTS.map((f) => {
    try {
      return JSON.parse(readFileSync(f, 'utf8'));
    } catch {
      return {};
    }
  });
  const all = {};
  for (const id of new Set([...Object.keys(list), ...Object.keys(own)]))
    all[id] = { ...list[id], ...own[id] };
  return all;
}

/** Which pages have a picture of themselves with things in them (v4/tools/ghosts.mjs). */
function ghosts() {
  try {
    return JSON.parse(readFileSync(join(GHOSTS, 'index.json'), 'utf8'));
  } catch {
    return {};
  }
}

export function dressScript() {
  const now = [SCRIPT, GHOST, MAC, join(GHOSTS, 'index.json'), ...LISTS]
    .map((f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0)
    .join(' ');
  if (!kept || now !== at) {
    kept = Buffer.from(
      readFileSync(SCRIPT, 'utf8')
        .replace("'__TONES__'", () => JSON.stringify(tones()))
        .replace("'__LOGOS__'", () => JSON.stringify(logos))
        .replace("'__HEADS__'", () => JSON.stringify(HEADS)) +
        readFileSync(GHOST, 'utf8').replace("'__GHOSTS__'", () => JSON.stringify(ghosts())) +
        readFileSync(MAC, 'utf8'),
    );
    at = now;
  }
  return kept;
}
