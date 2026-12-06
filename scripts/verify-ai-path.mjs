import { execFileSync, spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Windows uses CRLF in the native clipboard. Normalize actual clipboard reads only;
// expected visible text stays exact, including all other whitespace and content.
const base = 'http://127.0.0.1:4179/ai-path/';
const artifacts = 'artifacts/ai-path-qa';
const python = process.env.QA_PYTHON || 'python3';
const programIds = ['explore', 'build', 'space', 'furniture', 'create', 'comics', 'qa', 'game', 'ml', 'hack', 'grant', 'frontier', 'books', 'designlab', 'vibe', 'ml-python', 'ml-data', 'ml-vision', 'ml-text', 'ml-audio', 'ml-series', 'ml-tuning', 'career', 'unity'];
const neuralCourseIds = ['ml-python', 'ml', 'ml-data', 'ml-vision', 'ml-text', 'ml-audio', 'ml-series', 'ml-tuning'];
const projectPreviewSources = {
  build: 'assets/testit.webp', space: 'assets/architectural.webp', furniture: 'assets/furniture/luma01-hero.webp',
  create: 'assets/rustclip.webp', comics: 'assets/comics/issue-02-cover.webp', qa: 'assets/testit.webp',
  game: 'assets/awakening/city-day.webp', designlab: 'assets/design-lab/room-3d-preview.png'
};
const groups = {
  neural: neuralCourseIds, explore: ['explore', 'career'], visual: ['furniture', 'space', 'designlab', 'comics', 'books', 'create'],
  build: ['build', 'designlab', 'vibe', 'qa', 'game', 'unity'], research: ['ml', 'hack', 'grant', 'frontier']
};
const server = spawn(python, ['-m', 'http.server', '4179', '--bind', '127.0.0.1', '--directory', 'dist'], {
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', b => { serverLog += String(b).slice(-2000); });
server.stderr.on('data', b => { serverLog += String(b).slice(-2000); });

async function startServer() {
  for (let i = 0; i < 60; i += 1) {
    if (server.exitCode !== null) throw new Error('Server exited: ' + serverLog);
    try {
      const response = await fetch(base);
      await response.arrayBuffer();
      if (response.status === 200) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Preview server not ready: ' + serverLog);
}
function assert(condition, message) {
  if (!condition) throw new Error('AI PATH acceptance failed: ' + message);
}
async function ids(locator) {
  return locator.evaluateAll(elements => elements.map(el => el.dataset.program));
}
function sameMembers(actual, expected) {
  return actual.length === expected.length && [...actual].sort().join('|') === [...expected].sort().join('|');
}
function committedContext(url) {
  const params = new URL(url).searchParams;
  return Object.fromEntries(['program', 'level', 'pace'].map(key => [key, params.get(key)]));
}
async function schoolLink(page, locator, path, context, label) {
  const target = new URL(await locator.getAttribute('href'), page.url());
  const expected = new URL(path, base);
  assert(target.origin === expected.origin && target.pathname === expected.pathname && target.hash === expected.hash, `${label} opens its intended school destination`);
  if (context?.program) {
    for (const key of ['program', 'level', 'pace']) assert(target.searchParams.get(key) === context[key], `${label} keeps the committed ${key}`);
  }
  return target.href;
}
async function noOverflow(page, stage) {
  const report = await page.evaluate(() => ({
    viewport: innerWidth, document: document.documentElement.scrollWidth,
    offenders: [...document.querySelectorAll('body *')]
      .filter(el => el.getClientRects().length && getComputedStyle(el).position !== 'fixed')
      .map(el => ({ tag: el.tagName, id: el.id, class: el.getAttribute('class') || '',
        closestId: el.parentElement?.closest('[id]')?.id || '', text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 120),
        left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right) }))
      .filter(el => el.right > innerWidth + 1 || el.left < -1).slice(0, 30)
  }));
  if (report.document > report.viewport + 1) console.error('AI_PATH_OVERFLOW', stage, JSON.stringify(report));
  assert(report.document <= report.viewport + 1, `No document horizontal overflow: ${stage}`);
}
// Exercise the native disclosure controls before testing content retained below them.
// Never force visibility in the DOM: a broken summary or hidden ancestor must fail.
async function revealTarget(page, target) {
  const locator = typeof target === 'string' ? page.locator(target) : target;
  const ancestors = await locator.evaluate(el => {
    const details = [...document.querySelectorAll('details')];
    const result = [];
    for (let node = el; node; node = node.parentElement) {
      if (node.tagName === 'DETAILS' && !node.open) result.unshift(details.indexOf(node));
    }
    return result;
  });
  for (const index of ancestors) {
    const disclosure = page.locator('details').nth(index);
    await disclosure.locator(':scope > summary').click();
    assert(await disclosure.evaluate(el => el.open), 'Native summary opens the retained content');
  }
}
async function screenshot(page, width, stage, selector) {
  if (selector) {
    await revealTarget(page, selector);
    await page.locator(selector).evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }
  else await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.locator('img').evaluateAll(images => Promise.all(images.filter(img => {
    const rect = img.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
  }).map(img => img.decode())));
  await noOverflow(page, stage);
  await page.screenshot({ path: `${artifacts}/ai-path-${width}-${stage}.png`, animations: 'disabled' });
}
async function responsivePageBounds(page) {
  const original = page.viewportSize();
  try {
    // Include narrow text pressure and both sides of the main layout boundaries.
    for (const width of [320, 359, 360, 361, 379, 380, 381, 679, 680, 681, 759, 760, 761, 1019, 1020, 1021, 1049, 1050, 1051, 1099, 1100, 1101, 1279, 1280, 1281]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await noOverflow(page, 'fresh page breakpoint ' + width);
    }
  } finally {
    await page.setViewportSize(original);
  }
}
async function schoolMetadata(page) {
  const description = await page.locator('meta[name="description"]').getAttribute('content');
  assert(new RegExp(`\\b${programIds.length}\\b`).test(description), 'Search description agrees with the 24-program catalogue');
  const sitemap = await readFile('dist/ai-path/sitemap.xml', 'utf8');
  const urls = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return doc.querySelector('parsererror') ? null : [...doc.querySelectorAll('loc')].map(node => node.textContent);
  }, sitemap);
  const origin = 'https://safal207.github.io/test-it-python/ai-path/';
  const paths = ['', 'vibe-coding/', 'studio.html', 'neural-courses.html', 'career-research.html', 'neural-networks.html',
    'examples/flora.html', 'examples/mori.html', 'examples/dal.html', 'examples/my-cosmos.html',
    'examples/pocitel.html', 'examples/plan-to-space.html', 'examples/ai-desk.html'];
  assert(urls && new Set(urls).size === urls.length && paths.every(path => urls.includes(origin + path)), 'Sitemap lists every public school and showcase route without duplicates');
  for (const name of ['flora', 'mori', 'dal', 'my-cosmos', 'ai-desk']) {
    const html = await readFile(`dist/ai-path/examples/${name}.html`, 'utf8');
    assert(html.includes(`<link rel="canonical" href="${origin}examples/${name}.html">`), 'Example identifies its canonical published address: ' + name);
  }
}
async function schoolNavigationAccess(page, width) {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('#programList .program').first().waitFor({ state: 'attached' });
  await page.bringToFront();
  await page.keyboard.press('Tab');
  const skip = page.locator('.school-skip');
  assert(await skip.evaluate(link => document.activeElement === link), 'First Tab exposes the skip-to-content link');
  // Focus can update before its CSS transform is painted in the browser container.
  await page.waitForFunction(() => {
    const link = document.querySelector('.school-skip');
    return document.activeElement === link && link.matches(':focus') && link.getBoundingClientRect().top >= 0;
  }, null, { timeout: 2000 });
  assert(await skip.evaluate(link => getComputedStyle(link).opacity === '1'), 'Focused skip link is visibly rendered');
  await assertUncovered(skip, 'Focused skip link');
  await page.keyboard.press('Enter');
  assert(await page.locator('#top').evaluate(main => document.activeElement === main), 'Skip link moves keyboard focus to the main content');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.school-skip')).opacity === '0', null, { timeout: 2000 });
  assert(await skip.evaluate(link => getComputedStyle(link).pointerEvents === 'none'), 'Inactive skip link is invisible and cannot cover page controls');
  const toggle = page.locator('#schoolMenuToggle');
  const menu = page.locator('#schoolMenu');
  assert(await toggle.getAttribute('aria-controls') === 'schoolMenu' && await toggle.getAttribute('aria-expanded') === 'false' && !(await menu.isVisible()), 'Closed navigation exposes its correct accessible state');
  if (width <= 1100) {
    assert(await toggle.isVisible(), 'Compact header offers a visible menu action');
    await toggle.focus();
    await page.keyboard.press('Enter');
    assert(await toggle.getAttribute('aria-expanded') === 'true' && await menu.isVisible(), 'Keyboard opens compact navigation');
    await page.keyboard.press('Tab');
    assert(await menu.evaluate(nav => nav.contains(document.activeElement)), 'Tab reaches the open navigation links');
    await noOverflow(page, 'open compact menu ' + width);
    await page.screenshot({ path: `${artifacts}/ai-path-${width}-school-menu.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    assert(!(await menu.isVisible()) && await toggle.getAttribute('aria-expanded') === 'false' && await toggle.evaluate(button => document.activeElement === button), 'Escape closes the menu and restores toggle focus');
    await page.keyboard.press('Space');
    const target = menu.locator('a[href^="#"]').first();
    const hash = await target.getAttribute('href');
    await target.focus();
    await page.keyboard.press('Enter');
    assert(new URL(page.url()).hash === hash && !(await menu.isVisible()) && await toggle.getAttribute('aria-expanded') === 'false', 'Choosing a section closes the menu and navigates to that section');
  } else {
    assert(!(await toggle.isVisible()) && await page.locator('.navlinks').isVisible(), 'Wide header uses its visible desktop navigation');
    const original = page.viewportSize();
    for (const boundary of [1099, 1100, 1101]) {
      await page.setViewportSize({ width: boundary, height: 844 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert(await toggle.isVisible() === (boundary <= 1100), 'Menu switches at the compact header boundary: ' + boundary);
      await noOverflow(page, 'header boundary ' + boundary);
    }
    await page.setViewportSize(original);
  }
  if (width === 390) {
    const original = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 280 });
    await toggle.focus();
    await page.keyboard.press('Enter');
    const lastLink = menu.locator('a').last();
    await lastLink.scrollIntoViewIfNeeded();
    await assertUncovered(lastLink, 'Last menu link remains reachable on a short screen');
    assert(await menu.evaluate(nav => nav.scrollHeight > nav.clientHeight && nav.scrollTop > 0), 'Short menu scrolls internally to reveal every destination');
    await noOverflow(page, 'short screen menu');
    await page.screenshot({ path: `${artifacts}/ai-path-320x280-short-school-menu.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    assert(!(await menu.isVisible()) && await toggle.evaluate(button => document.activeElement === button), 'Short screen menu still closes with Escape');
    await page.setViewportSize(original);
  }
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('#programList .program').first().waitFor({ state: 'attached' });
}
async function schoolEntry(context, width) {
  const page = await context.newPage();
  try {
    const response = await page.goto(new URL('../', base).href, { waitUntil: 'domcontentloaded' });
    assert(response?.status() === 200, 'Public root returns the Python trainer');
    const link = page.getByRole('link', { name: 'Онлайн-школа AI PATH', exact: true });
    assert(await link.isVisible(), `Public root exposes the school entrance at ${width}px`);
    assert(await link.getAttribute('href') === 'ai-path/', 'School entrance uses a project-relative URL');
    const bounds = await link.boundingBox();
    assert(bounds && bounds.height >= 44, 'School entrance provides a 44px touch target');
    await noOverflow(page, 'Python trainer school entrance ' + width);
    await page.screenshot({ path: `${artifacts}/ai-path-${width}-root-school-entry.png`, animations: 'disabled' });
    await link.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(base);
    await page.locator('#programList .program').first().waitFor({ state: 'attached' });
    assert(sameMembers(await ids(page.locator('#programList .program')), programIds), 'Root school entrance opens all 24 programs');
  } finally {
    await page.close();
  }
}
async function compactLanding(page, width) {
  const heroProjects = page.locator('#hero-projects');
  const heroProjectSpecs = [
    { id: 'python', image: 'assets/testit.webp', title: /Test it.*Python/, source: 'https://safal207.github.io/test-it-python/' },
    { id: 'game', image: 'assets/awakening/city-day.webp', preview: 'assets/hero/game-20261019.webp', title: /Пробуждение/, source: 'https://github.com/safal207/Awakening/tree/e7d816954daf4341710bfc554ca27d49a754a20b' },
    { id: 'room', image: 'assets/design-lab/room-3d-preview.png', title: /Room Control/, source: 'https://safal207.github.io/room-control-studio/' }
  ];
  const heroButtons = heroProjects.locator('button[data-hero-project]');
  assert(await heroProjects.locator('button').count() === 3 && await heroProjects.locator('button[data-hero-project]:visible').count() === 3 && sameMembers(await heroButtons.evaluateAll(buttons => buttons.map(button => button.dataset.heroProject)), heroProjectSpecs.map(project => project.id)), 'Hero offers three visible native buttons for real Python, game and room projects');
  assert(await page.locator('.hero img[src="assets/furniture/luma01-hero.webp"]').count() === 0, 'Hero showcase replaces the lone furniture concept');
  for (const { id, preview } of heroProjectSpecs) {
    const thumbnail = heroProjects.locator(`[data-hero-project="${id}"] img`);
    assert(await thumbnail.getAttribute('src') === (preview || `assets/hero/${id}.webp`) && await thumbnail.getAttribute('loading') !== 'lazy', `Hero loads the matching lightweight project preview eagerly: ${id}`);
    await thumbnail.evaluate(image => image.decode());
    assert(await thumbnail.evaluate(image => image.naturalWidth > 0 && image.naturalHeight > 0), `Hero project preview decodes: ${id}`);
  }
  const heroBounds = await heroProjects.evaluate(panel => {
    const { left, right, height } = panel.getBoundingClientRect();
    return { left, right, height, cards: [...panel.querySelectorAll('button[data-hero-project]')].map(button => {
      const { left, right, top, width, height } = button.getBoundingClientRect();
      const label = button.querySelector('span');
      const labelBounds = label.getBoundingClientRect();
      return { left, right, top, width, height, bottom: top + height,
        label: label.textContent.trim(), labelSize: parseFloat(getComputedStyle(label).fontSize),
        labelFits: labelBounds.left >= left && labelBounds.right <= right && labelBounds.bottom <= top + height };
    }) };
  });
  assert(heroBounds.left >= -1 && heroBounds.right <= width + 1 && heroBounds.cards.every(card => card.width > 0 && card.height > 0 && card.left >= heroBounds.left - 1 && card.right <= heroBounds.right + 1), `All three hero projects fit within the panel and viewport at ${width}px`);
  assert(heroBounds.cards.every(card => card.label && card.labelSize >= 12 && card.labelFits), `Hero preview labels remain readable and contained at ${width}px`);
  assert(heroBounds.cards.every((card, index) => heroBounds.cards.slice(index + 1).every(other =>
    card.right <= other.left + 1 || other.right <= card.left + 1 || card.bottom <= other.top + 1 || other.bottom <= card.top + 1)), `Hero previews never overlap at ${width}px`);
  await heroProjects.screenshot({ path: `${artifacts}/ai-path-${width}-hero-projects.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  const heroURL = page.url();
  for (const { id, image, title, source } of heroProjectSpecs) {
    const trigger = heroProjects.locator(`button[data-hero-project="${id}"]`);
    await trigger.focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#projectLightbox').evaluate(dialog => dialog.open), `Keyboard opens the hero project preview: ${id}`);
    const fullImage = page.locator('#galleryImage');
    assert(await fullImage.getAttribute('src') === image && title.test(await page.locator('#galleryTitle').innerText()) && await page.locator('#gallerySource').getAttribute('href') === source, `Hero viewer shows the matching original project and source: ${id}`);
    await fullImage.evaluate(image => image.decode());
    await page.keyboard.press('Escape');
    assert(!(await page.locator('#projectLightbox').evaluate(dialog => dialog.open)) && await trigger.evaluate(button => document.activeElement === button), `Escape closes the hero preview and restores its trigger focus: ${id}`);
    assert(page.url() === heroURL && !(await page.locator('#selected').isVisible()) && !(await page.locator('#results').isVisible()) && !(await page.locator('#selectionDock').isVisible()), `Previewing ${id} does not navigate or manufacture a program choice`);
  }
  const libraryIds = ['projects-library', 'creative-library', 'design-library', 'parent-library', 'resource-library'];
  const initial = await page.evaluate(() => {
    const hero = document.querySelector('.hero').getBoundingClientRect();
    const menu = document.querySelector('#programs').getBoundingClientRect();
    const selector = document.querySelector('#selector').getBoundingClientRect();
    return { height: document.documentElement.scrollHeight, menuGap: menu.top - hero.bottom, quizAfterMenu: selector.top >= menu.bottom - 1,
      disclosures: [...document.querySelectorAll('details.content-disclosure:not(#programs)')].map(el => ({ id: el.id, open: el.open })),
      menuSection: document.querySelector('#programs').tagName === 'SECTION' };
  });
  assert(initial.menuSection && await page.locator('#programs').isVisible(), 'Fresh landing exposes the program menu as a visible section');
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), neuralCourseIds) && await page.locator('#showAllPrograms').isVisible(), 'Fresh menu exposes all eight neural courses and a clear action for the other programs');
  assert(sameMembers(initial.disclosures.map(item => item.id), libraryIds) && initial.disclosures.every(item => !item.open), 'Fresh landing keeps all five detail libraries closed');
  assert(initial.menuGap >= -1 && initial.menuGap < 100 && initial.quizAfterMenu, 'Visual program menu immediately follows the hero, with the guided quiz after it');
  assert(await page.locator('.first-project-section, #navigatorStart').count() === 0, 'Fresh landing removes the duplicate Navigator offer while keeping its old URL anchor');
  assert(await page.locator('#portfolio').isVisible() && await page.locator('#web-studio').isVisible(), 'Compact portfolio overview remains visible without opening a library');
  if (width === 1440) assert(initial.height < 8500, `Fresh desktop landing fits the compact page budget with its eight-course menu: ${initial.height}px`);
  await page.locator('#programList .program:visible img').evaluateAll(images => Promise.all(images.map(async image => {
    image.loading = 'eager'; await image.decode();
  })));
  await noOverflow(page, 'compact landing ' + width);
  await page.screenshot({ path: `${artifacts}/ai-path-${width}-landing-overview.png`, fullPage: true, animations: 'disabled' });
  const library = page.locator('#projects-library');
  const librarySummary = library.locator(':scope > summary');
  await librarySummary.focus();
  await page.keyboard.press('Space');
  assert(await library.evaluate(el => el.open) && await page.locator('#examples').isVisible(), 'Project library summary opens its retained cases by keyboard');
  await page.keyboard.press('Enter');
  assert(!(await library.evaluate(el => el.open)) && await librarySummary.evaluate(el => document.activeElement === el), 'Project library closes by keyboard without losing focus');

  const route = '?program=build&level=basic&pace=light';
  await page.goto(base + route + '#selected', { waitUntil: 'domcontentloaded' });
  await selected(page, 'build');
  const before = new URL(page.url());
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), neuralCourseIds), 'Deep-linked plan retains the eight visible neural courses');
  await page.locator('#hero-programs').focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('#programs').isVisible(), 'Keyboard hero entrance reaches the visible program menu');
  assert(new URL(page.url()).search === before.search && new URL(page.url()).hash === '#courses', 'Catalogue fragment navigation preserves the selected program, level and pace');
  const nextProgram = await page.locator('#programList .program[hidden]').first().getAttribute('data-program');
  await page.locator('#showAllPrograms').focus();
  await page.keyboard.press('Enter');
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), programIds), 'Keyboard show-all action exposes every one of the 24 programs');
  assert(await page.locator(`#programList [data-program="${nextProgram}"]`).evaluate(el => document.activeElement === el), 'Show-all moves keyboard focus to the first newly available program');
  await revealTarget(page, '#website-programs');
  const websitePrograms = await page.locator('#website-programs').innerText();
  assert(/AI Разработчик/.test(websitePrograms) && /8 недел/.test(websitePrograms) && /Design Lab/.test(websitePrograms) && /6 недел/.test(websitePrograms) && /Vibe Coding|Вайбкодинг/.test(websitePrograms) && /16 недел/.test(websitePrograms), 'Adjacent website-program comparison explains all three distinct schedules');

  await page.goto(base + route + '#result-gallery', { waitUntil: 'domcontentloaded' });
  assert(await page.locator('#parent-library').evaluate(el => el.open) && await page.locator('#result-gallery').isVisible(), 'Existing parent-gallery deep link opens its containing library');
  assert(!(await page.locator('#creative-library').evaluate(el => el.open)), 'Unrelated creative library remains closed on a parent deep link');
  await page.locator('#result-gallery a.parent-example[href="#comics"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(base + route + '#comics');
  assert(await page.locator('#creative-library').evaluate(el => el.open) && await page.locator('#comics').isVisible(), 'Same-page keyboard link opens the nested comics section');
  assert(new URL(page.url()).search === before.search, 'Nested project navigation preserves the chosen plan parameters');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForURL(base + route + '#result-gallery');
  assert(await page.locator('#parent-library').evaluate(el => el.open) && await page.locator('#result-gallery').isVisible(), 'Browser Back restores the originating parent-gallery fragment');
  await page.goto(base + route + '#furniture', { waitUntil: 'domcontentloaded' });
  assert(await page.locator('#creative-library').evaluate(el => el.open) && await page.locator('#furniture').isVisible(), 'Existing furniture deep link opens its containing library');
  assert(new URL(page.url()).search === before.search, 'Furniture deep link preserves program, level and pace');
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('#programList .program').first().waitFor({ state: 'attached' });
}
async function catalogPresentation(page, width) {
  await revealTarget(page, '#programList');
  if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
  await page.locator('#programList img').evaluateAll(images => Promise.all(images.map(async image => {
    image.loading = 'eager'; await image.decode();
  })));
  const report = await page.locator('#programList .program').evaluateAll(cards => cards.map(card => {
    const body = card.querySelector('.program-body');
    const covers = [...card.querySelectorAll('.program-media img')];
    const clipped = [];
    if (body) {
      const bounds = body.getBoundingClientRect();
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        if ([...range.getClientRects()].some(rect => rect.width && rect.height &&
          (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1))) {
          clipped.push(walker.currentNode.textContent.trim());
        }
      }
    }
    return { id: card.dataset.program, covers: covers.length, alt: covers.every(img => img.alt.trim().length > 0),
      source: covers[0]?.getAttribute('src'), decoded: covers.every(img => img.complete && img.naturalWidth > 0),
      category: card.querySelector('.program-category')?.textContent.trim(),
      provenance: card.querySelector('.program-cover-note')?.textContent.trim(),
      role: card.querySelector('.program-role')?.textContent.trim(),
      result: card.querySelector('.program-result.program-outcome')?.textContent.trim(),
      resultLabel: card.querySelector('.program-outcome-label')?.textContent.trim(),
      skill: card.querySelector('.program-skill')?.textContent.trim(),
      body: Boolean(body), clipped,
      indexedCover: card.querySelector('.program-cover-index[aria-hidden="true"]')?.textContent.trim().length > 0,
      nestedActions: card.querySelectorAll('button, a, input, select, textarea, [tabindex]').length };
  }));
  assert(sameMembers(report.map(card => card.id), programIds), 'Visual menu preserves all 24 distinct programs');
  assert(new Set(report.map(card => card.source)).size === programIds.length, 'Every program has its own illustration');
  for (const card of report) {
    assert(card.covers === 1 && card.alt, `Program has one cover with an explicit alternative-text decision: ${card.id}`);
    const neuralCourse = neuralCourseIds.includes(card.id);
    assert(card.source === (card.id === 'unity' ? 'assets/unity-games/crystal-route.webp' : neuralCourse ? `assets/neural-course-cards/${card.id}-640.webp` : `assets/program-cards-20261102/${card.id}-640.webp`) && card.decoded, `Program illustration loads from its own local asset: ${card.id}`);
    assert(card.provenance === (neuralCourse ? 'Иллюстрация курса' : 'AI-иллюстрация') && card.category?.length > 3, `Illustration names its category and is not presented as a project screenshot: ${card.id}`);
    assert(card.indexedCover && /^Попробуешь роль\s+\S/.test(card.role || '') && card.role.length > 20, `Program has a numbered cover and a readable exploratory role at ${width}px: ${card.id}`);
    assert(/^Практика\s+\S/.test(card.skill || ''), `Skill label is separated from its content for accessible reading: ${card.id}`);
    assert(card.resultLabel === 'Создашь' && card.result?.length > 12 && card.skill?.length > 12 && card.result !== card.skill, `Program separately explains what the visitor will make and practise: ${card.id}`);
    assert(card.body && card.clipped.length === 0, `Program text fits its card at ${width}px: ${card.id} ${JSON.stringify(card.clipped)}`);
    assert(card.nestedActions === 0, `Program remains one keyboard action without nested controls: ${card.id}`);
  }
  await noOverflow(page, 'visual catalog ' + width);
  // Capture the expanded catalogue with decoded covers and without sticky chrome.
  await page.locator('#programList').screenshot({ path: `${artifacts}/ai-path-${width}-catalog.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
}
async function catalogSearch(page, width) {
  await revealTarget(page, '#programList');
  const search = page.locator('#programSearch');
  const clear = page.locator('#clearProgramSearch');
  const empty = page.locator('#catalogEmpty');
  const visibleCards = page.locator('#programList .program:visible');
  const routeBefore = page.url();
  const selectedBefore = await ids(page.locator('#programList .program[aria-pressed="true"]'));
  assert(await search.getAttribute('type') === 'search', 'Program menu exposes a native search input');
  assert(await search.evaluate(el => Boolean(el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'))), 'Program search has an accessible name');
  assert(await clear.evaluate(el => el.tagName === 'BUTTON' && el.type === 'button'), 'Clear search uses a native button');
  assert(await page.locator('#catalogCount').getAttribute('aria-live') === 'polite', 'Program count changes are announced without interrupting the visitor');

  async function resultsMatch(expected, label) {
    const actual = await ids(visibleCards);
    assert(sameMembers(actual, expected), `${label}: ${actual.join(', ')}`);
    assert((await page.locator('#catalogCount').innerText()).includes(`${expected.length} из ${programIds.length}`), `Visible count agrees with ${label}`);
    assert(await empty.isVisible() === (expected.length === 0), `Empty-state visibility agrees with ${label}`);
    assert(await page.locator('#programList .program').count() === programIds.length, 'Searching and filtering never removes or duplicates a program');
  }

  await page.locator('#catalogFilters [data-filter="all"]').click();
  await search.fill('  aMaZoN kDp  ');
  await resultsMatch(['books'], 'Search ignores case and surrounding spaces');
  await page.locator('#catalogFilters [data-filter="build"]').click();
  await resultsMatch([], 'Category and search combine instead of silently replacing one another');
  await clear.focus();
  await page.keyboard.press('Enter');
  assert(await search.inputValue() === '' && await search.evaluate(el => document.activeElement === el), 'Keyboard clear empties the query and restores search focus');
  await resultsMatch(groups.build, 'Clearing search preserves the chosen category');

  await search.fill('нет такой программы 987654321');
  await resultsMatch([], 'Unknown query gives an honest empty state');
  const reset = empty.getByRole('button');
  assert(await reset.count() === 1, 'Empty state offers one clear reset action');
  await reset.focus();
  await page.keyboard.press('Space');
  assert(await search.inputValue() === '' && await page.locator('#catalogFilters [data-filter="all"]').getAttribute('aria-pressed') === 'true', 'Empty-state reset clears both query and category');
  await resultsMatch(programIds, 'Reset restores all 24 programs');

  const role = (await page.locator('#programList [data-program="furniture"] .program-role').innerText()).replace(/^Попробуешь роль\s*:?\s*/, '').trim();
  await search.fill(role);
  assert((await ids(visibleCards)).includes('furniture'), 'Menu can be searched by a program role as well as its name');
  await search.fill('монтаж');
  assert((await ids(visibleCards)).includes('create'), 'Menu search finds a practical skill in the video program');
  await search.fill('сайт');
  await resultsMatch(['build', 'designlab', 'vibe'], 'Website search brings the three relevant programs together');
  await page.locator('#programList .program:visible img').evaluateAll(images => Promise.all(images.map(async image => {
    image.loading = 'eager'; await image.decode();
  })));
  await noOverflow(page, 'three website program cards ' + width);
  await page.locator('#programs').screenshot({ path: `${artifacts}/ai-path-${width}-program-menu-web.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  await clear.click();
  if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
  await resultsMatch(programIds, 'Full menu remains reachable after searching');
  assert(page.url() === routeBefore && sameMembers(await ids(page.locator('#programList .program[aria-pressed="true"]')), selectedBefore), 'Browsing menu results does not rewrite the committed program or shared URL');
  await noOverflow(page, 'menu search and filters ' + width);
}
async function clickWithoutJump(page, selector, label) {
  const button = page.locator(selector);
  await button.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await button.click();
  const after = await page.evaluate(() => scrollY);
  assert(Math.abs(after - before) < 160, `${label} keeps the visitor in the quiz (${before} → ${after})`);
}
async function chooseQuiz(page, { goal, interest, level = 'zero', pace = 'balanced' }) {
  await page.locator(`#goals [data-goal="${goal}"]`).click();
  if (interest) await page.locator(`#interests [data-interest="${interest}"]`).click();
  await page.locator(`#levels [data-level="${level}"]`).click();
  await page.locator(`#paces [data-pace="${pace}"]`).click();
  await page.locator('#showRecommendation').click();
}
async function selected(page, id) {
  await page.locator('#selected').waitFor({ state: 'visible' });
  assert(await page.locator('#selected').isVisible(), `Selected route is visible: ${id}`);
  assert(new URL(page.url()).searchParams.get('program') === id, `URL preserves explicit selection: ${id}`);
  assert((await page.locator('#selTitle').innerText()).trim().length > 0, 'Selected program has a title');
  assert((await page.locator('#selRequirement').innerText()).trim().length > 0, 'Selected route states its starting level');
  for (const selector of ['#selPaceNote', '#selFirstTask', '#selOutcome']) {
    assert((await page.locator(selector).innerText()).trim().length > 12, `Selected route explains ${selector}`);
  }
  assert((await page.locator('#selFit').innerText()).trim().length > 20, `Selected program explains who should choose it: ${id}`);
  const readiness = page.locator('#selected-readiness');
  assert(await readiness.evaluate(el => el.tagName === 'DETAILS'), 'Readiness and scope use a native disclosure');
  const criteria = (await page.locator('#selReadiness > li').allTextContents()).map(text => text.trim());
  assert(criteria.length === 2 && criteria.every(text => text.length > 20) && new Set(criteria).size === 2, `Selected program has two readable, distinct readiness criteria: ${id}`);
  const core = (await page.locator('#selCore').textContent()).trim();
  const extra = (await page.locator('#selExtra').textContent()).trim();
  assert(core.length > 20 && extra.length > 20 && core !== extra, `Selected program distinguishes core work from optional extensions: ${id}`);
  const visual = await page.locator('.selection-visual').evaluate(el => ({
    visible: [...el.querySelectorAll('figure')].filter(figure => figure.getClientRects().length).map(figure => figure.id),
    projectSrc: el.querySelector('#selImage').getAttribute('src'), projectAlt: el.querySelector('#selImage').alt,
    projectCaption: el.querySelector('#selImageCaption').textContent.trim(),
    conceptSrc: el.querySelector('#selConceptImage').getAttribute('src'), conceptAlt: el.querySelector('#selConceptImage').alt,
    conceptCaption: el.querySelector('#selConcept figcaption').textContent.trim()
  }));
  if (id === 'designlab') {
    assert(visual.visible.length === 0, 'Design Lab replaces the duplicate hero image with its model-and-plan panel');
    assert(await page.locator('#program3d').isVisible(), '3D scene is visible inside the selected program');
    assert((await page.locator('#program3dPoster').getAttribute('src')).includes('-3d-preview.png'), 'Selected program uses an actual rendered-model poster');
  } else if (projectPreviewSources[id]) {
    assert(visual.visible.join('|') === 'selPreview' && visual.projectSrc === projectPreviewSources[id], `Selected program preserves its source-backed project preview: ${id}`);
    assert(visual.projectAlt.length > 12 && visual.projectCaption === visual.projectAlt, `Selected project preview retains its attribution: ${id}`);
    assert(visual.conceptSrc === null && visual.conceptAlt === '', `Project preview clears a previous conceptual illustration: ${id}`);
  } else {
    const expectedConcept = id === 'unity' ? 'assets/unity-games/crystal-route.webp' : neuralCourseIds.includes(id) ? `assets/neural-course-cards/${id}.webp` : `assets/program-cards-20261102/${id}.webp`;
    assert(visual.visible.join('|') === 'selConcept' && visual.conceptSrc === expectedConcept, `Selected program shows its own conceptual illustration: ${id}`);
    assert(visual.conceptAlt.trim().length > 12 && visual.conceptCaption.includes('AI-иллюстрация'), `Conceptual art is explicitly distinguished from a project result: ${id}`);
    await page.locator('#selConceptImage').evaluate(async image => { image.loading = 'eager'; await image.decode(); });
    assert(await page.locator('#selConceptImage').evaluate(image => image.complete && image.naturalWidth > 0), `Selected conceptual illustration decodes: ${id}`);
    assert(visual.projectSrc === null && visual.projectAlt === '' && visual.projectCaption === '', `Conceptual route clears previous project imagery and attribution: ${id}`);
  }
  const summary = await page.locator('#curriculumSummary').innerText();
  for (const selector of ['#selDuration', '#selMeetings']) {
    assert(!summary.includes((await page.locator(selector).innerText()).trim()), `Curriculum summary does not repeat the selected ${selector}: ${id}`);
  }
}
async function curriculumPresentation(page, width, id) {
  const links = await page.locator('nav.plan-nav a').evaluateAll(elements => elements.map(el => el.getAttribute('href')));
  assert(links.join('|') === '#selected-result|#selected-curriculum|#start', 'Plan navigation exposes result, curriculum and contact in order');
  for (const target of links) assert(await page.locator(target).count() === 1 && await page.locator(target).isVisible(), `Plan navigation has one visible destination: ${target}`);
  assert(await page.locator('#selected-result #selOutcome').count() === 1, 'Result link leads to the current learning outcome');
  const curriculum = page.locator('#selected-curriculum');
  assert(await curriculum.evaluate(el => el.tagName === 'DETAILS'), 'Curriculum uses a native disclosure');
  assert(await page.locator('#selKit').evaluate(el => el.closest('details')?.classList.contains('takeaway-box')), 'Deliverable files remain available in their own native disclosure');
  if (await curriculum.evaluate(el => el.open)) await curriculum.locator(':scope > summary').click();
  const routeBefore = new URL(page.url());
  await page.locator('nav.plan-nav a[href="#selected-curriculum"]').focus();
  await page.keyboard.press('Enter');
  const routeAfter = new URL(page.url());
  assert(routeAfter.search === routeBefore.search && routeAfter.hash === '#selected-curriculum', 'Curriculum navigation preserves the program URL and opens its section');
  assert(await curriculum.evaluate(el => el.open && document.activeElement === el), 'Curriculum navigation opens and focuses its destination');
  assert(await page.locator('#selected-curriculum #selSteps li').count() > 0, 'Curriculum link leads to the complete selected step list');
  const clipped = await page.locator('#selSteps li').evaluateAll(steps => steps.flatMap(step => {
    const bounds = step.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(step.lastElementChild);
    return [...range.getClientRects()].some(rect => rect.width && rect.height &&
      (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1))
      ? [step.textContent.trim()] : [];
  }));
  assert(clipped.length === 0, `All selected curriculum text fits at ${width}px: ${id} ${JSON.stringify(clipped)}`);
  await assertUncovered(page.locator('#curriculumTitle'), 'Curriculum heading after plan navigation');
  await noOverflow(page, 'selected curriculum ' + id + ' ' + width);
  await page.locator('#selected-curriculum').screenshot({ path: `${artifacts}/ai-path-${width}-${id}-curriculum.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
}
async function resizeSelectedViewport(page, width, height) {
  await page.setViewportSize({ width, height });
  const snapshot = await page.evaluate(() => {
    const columns = selector => getComputedStyle(document.querySelector(selector)).gridTemplateColumns.trim().split(/\s+/).length;
    return { innerWidth, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth,
      media760: matchMedia('(max-width: 760px)').matches, media360: matchMedia('(max-width: 360px)').matches,
      heroColumns: columns('.selection-hero'), stepsColumns: columns('#selSteps') };
  });
  if (snapshot.scrollWidth > snapshot.innerWidth + 1) console.log('AI_PATH_RESIZE_SNAPSHOT', JSON.stringify({ targetWidth: width, ...snapshot }));
  // The viewport command may resolve before its media-query layout reaches a rendering frame.
  // Readiness deliberately does not depend on scrollWidth: real overflow must still fail below.
  await page.waitForFunction(({ width, expected }) => {
    const columns = selector => {
      const style = getComputedStyle(document.querySelector(selector));
      return style.display === 'grid' ? style.gridTemplateColumns.trim().split(/\s+/).length : 0;
    };
    return innerWidth === width && document.documentElement.clientWidth === width &&
      matchMedia('(max-width: 760px)').matches === (width <= 760) &&
      matchMedia('(max-width: 360px)').matches === (width <= 360) &&
      columns('.selection-hero') === expected && columns('#selSteps') === expected;
  }, { width, expected: width <= 760 ? 1 : 2 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
}
async function selectedBreakpointChecks(page) {
  await page.goto(base + '?program=vibe&level=project&pace=deep#selected', { waitUntil: 'domcontentloaded' });
  await selected(page, 'vibe');
  await revealTarget(page, '#selected-curriculum');
  for (const width of [759, 760, 761, 1019, 1020, 1021]) {
    await resizeSelectedViewport(page, width, 900);
    const columns = await page.evaluate(() => ['.selection-hero', '#selSteps'].map(selector => {
      const style = getComputedStyle(document.querySelector(selector));
      return style.display === 'grid' ? style.gridTemplateColumns.trim().split(/\s+/).length : 0;
    }));
    const expected = width <= 760 ? 1 : 2;
    assert(columns.every(count => count === expected), `Selected hero and curriculum keep ${expected} readable columns at ${width}px: ${columns.join(', ')}`);
    await noOverflow(page, 'selected breakpoint ' + width);
    if (width === 760 || width === 761) await screenshot(page, width, 'selected-boundary', '#selected');
  }
  await resizeSelectedViewport(page, 320, 740);
  await noOverflow(page, 'selected restored 320');
  await page.screenshot({ path: `${artifacts}/ai-path-320-selected-restored.png`, fullPage: true, animations: 'disabled' });
}
async function contact(page) {
  const fallback = page.locator('#start details.message-fallback');
  if (!(await fallback.evaluate(el => el.open))) await fallback.locator('summary').click();
  assert(await page.locator('#contactMessage').isVisible(), 'Alternative contact draft opens from its summary');
  const message = await page.locator('#contactMessage').inputValue();
  const title = await page.locator('#selTitle').innerText();
  const url = new URL(await page.locator('#contactMentor').getAttribute('href'));
  assert(url.protocol === 'mailto:' && url.pathname === 'safal0645@gmail.com', 'Mentor contact uses the verified direct email');
  assert(url.searchParams.get('body') === message, 'Email draft matches the visible message');
  assert(message.includes(title) && message.includes('Мой уровень:') && message.includes('Желаемая нагрузка:'), 'Contact draft includes program, level and pace');
  assert(await page.locator('#contactMessage').evaluate(el => el.readOnly), 'Contact message can be inspected without being submitted');
  // No contact link is opened and no message is sent by this check.
  await page.evaluate(() => navigator.clipboard.writeText('qa-before-message'));
  await page.locator('#copyMessage').click();
  await page.waitForFunction(async expected => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n') === expected, message);
  assert(await page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n')) === message, 'Copy message writes the visible draft');
  assert((await page.locator('#enquiryCopyStatus').innerText()).includes('скопирован'), 'Copied request confirms success next to its action');
  await page.evaluate(() => navigator.clipboard.writeText('qa-before-link'));
  await page.locator('#copyLink').click();
  await page.waitForFunction(async () => ((await navigator.clipboard.readText()).replace(/\r\n/g, '\n')).startsWith('https://'));
  const copied = new URL(await page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n')));
  const current = new URL(page.url());
  for (const key of ['program', 'level', 'pace']) assert(copied.searchParams.get(key) === current.searchParams.get(key), `Copied route retains ${key}`);
  assert(copied.hash === '#selected', 'Copied route opens the selected program');
  assert((await page.locator('#planDownloadStatus').innerText()).includes('Ссылка на выбранную программу скопирована'), 'Copied route confirms success in the plan panel');
  await noOverflow(page, 'contact fallback expanded');
}
function canonicalRoute(page) {
  const current = new URL(page.url());
  const route = new URL('https://safal207.github.io/test-it-python/ai-path/');
  for (const key of ['program', 'level', 'pace']) route.searchParams.set(key, current.searchParams.get(key));
  route.hash = 'selected';
  return route.toString();
}
async function assertUncovered(locator, label) {
  const report = await locator.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right,
      width: innerWidth, height: innerHeight, uncovered: hit === el || el.contains(hit) };
  });
  assert(report.top >= 0 && report.bottom <= report.height + 1 && report.left >= 0 && report.right <= report.width + 1 && report.uncovered, `${label} is visible and not covered: ${JSON.stringify(report)}`);
}
async function contactNavigation(page, width) {
  assert(await page.locator('#headerAction').getAttribute('href') === '#selected', 'Header returns to the committed program');
  assert(await page.locator('#closingAction').getAttribute('href') === '#start', 'Closing action keeps the selected next step');
  await page.locator('#selTitle').focus();
  await page.locator('#selTitle').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  if (width <= 760) {
    await page.locator('#selectionDock').waitFor({ state: 'visible' });
    assert((await page.locator('#dockName').innerText()).trim() === (await page.locator('#selTitle').innerText()).trim(), 'Mobile dock names the committed program');
    assert(await page.locator('#dockPlan').getAttribute('href') === '#selected', 'Dock preserves access to the program plan');
    const program = new URL(page.url()).searchParams.get('program');
    const trialTarget = program === 'ml' ? '#lessonDemo' : ['game','unity','designlab','build','vibe'].includes(program) ? '#programPreview' : null;
    const action = page.locator(trialTarget ? '#dockTrial' : '#dockStart');
    assert(await action.getAttribute('href') === (trialTarget || '#start'), 'Dock offers the selected program’s next step');
    await assertUncovered(action, 'Mobile next-step button');
    await noOverflow(page, 'mobile selection dock visible');
    await action.click();
    if (trialTarget) {
      assert(new URL(page.url()).hash === trialTarget, 'Dock opens the trial before contact');
      await page.locator('#startJump').click();
    }
  } else {
    assert(!(await page.locator('#selectionDock').isVisible()), 'Desktop does not show the mobile dock');
    await page.locator('#startJump').click();
  }
  assert(await page.locator('#startTitle').evaluate(el => document.activeElement === el), 'Next-step action focuses the contact heading');
  await page.locator('#selectionDock').waitFor({ state: 'hidden' });
  await assertUncovered(page.locator('#startTitle'), 'Focused contact heading');
  await screenshot(page, width, 'contact', '#start');
}
function normalizePdfText(value) {
  return value.normalize('NFC').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim();
}
function inspectPdf(path) {
  return JSON.parse(execFileSync(python, ['-c', `
import json, sys
from pypdf import PdfReader
reader = PdfReader(sys.argv[1])
pages = [page.extract_text() or "" for page in reader.pages]
links = []
for page in reader.pages:
    for annotation in page.get("/Annots", []):
        action = annotation.get_object().get("/A")
        if action and action.get("/URI"):
            links.append(str(action["/URI"]))
print(json.dumps({"pages": pages, "links": links}, ensure_ascii=False))
`, path], { encoding: 'utf8', timeout: 10000, maxBuffer: 1024 * 1024 }));
}
async function downloadPlan(page, width, label, { minPages = 1 } = {}) {
  const current = new URL(page.url());
  const program = current.searchParams.get('program');
  const route = canonicalRoute(page);
  const expected = {
    title: (await page.locator('#selTitle').innerText()).trim(),
    outcome: (await page.locator('#selOutcome').innerText()).trim(),
    firstTask: (await page.locator('#selFirstTask').innerText()).trim(),
    fit: (await page.locator('#selFit').textContent()).trim(),
    core: (await page.locator('#selCore').textContent()).trim(),
    extra: (await page.locator('#selExtra').textContent()).trim(),
    readiness: (await page.locator('#selReadiness li').allTextContents()).map(text => text.trim()),
    starter: (await page.locator('#starterTemplate').textContent()).trim().split('\n').filter(Boolean),
    kit: await page.locator('#selKit li').allTextContents(),
    steps: await page.locator('#selSteps li span:last-child').allTextContents()
  };
  assert(expected.kit.length === 3, 'Selected offer has three concrete takeaways');
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#downloadPlan').click();
  const download = await downloadEvent;
  assert(download.suggestedFilename() === `ai-path-${program}-plan.pdf`, 'PDF filename identifies the selected program');
  const path = `${artifacts}/ai-path-${width}-${program}-${label}.pdf`;
  await download.saveAs(path);
  assert(await download.failure() === null, 'Program plan downloads successfully');
  const file = await readFile(path);
  assert(file.subarray(0, 5).toString('ascii') === '%PDF-', 'Downloaded file is an actual PDF');
  const pdf = inspectPdf(path);
  assert(pdf.pages.length >= minPages && pdf.pages.every(text => text.trim().length > 30), 'PDF has readable content on every expected page');
  const text = normalizePdfText(pdf.pages.join('\n'));
  for (const [key, value] of Object.entries(expected)) {
    for (const part of Array.isArray(value) ? value : [value]) assert(text.includes(normalizePdfText(part)), `Downloaded PDF contains the committed ${key}`);
  }
  const levels = { zero: 'с нуля', basic: 'есть небольшая база', project: 'есть свой проект' };
  const paces = { light: '2–3 ч', balanced: '4–6 ч', deep: '7+ ч' };
  assert(text.includes('МОЙ УРОВЕНЬ ' + levels[current.searchParams.get('level')]), 'Downloaded plan retains the committed level in its labeled card');
  assert(text.includes(normalizePdfText('НАГРУЗКА В НЕДЕЛЮ ' + paces[current.searchParams.get('pace')])), 'Downloaded plan retains the committed pace in its labeled card');
  assert(text.replace(/\s/g, '').includes(route.replace(/\s/g, '')), 'Downloaded PDF includes the readable canonical shared route');
  assert(pdf.links.includes(route), 'Downloaded PDF includes a clickable canonical shared route');
  assert(!text.includes('127.0.0.1'), 'Downloaded plan never shares the test server address');
  await page.waitForFunction(() => !document.querySelector('#downloadPlan').disabled);
  assert((await page.locator('#downloadPlan').innerText()).trim() === 'Скачать мой план · PDF ↓', 'PDF action returns to its ready state');
  return text;
}
async function pdfLoadingAndRetry(context, width) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const vendorRequests = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/\/vendor\/(jspdf\.umd\.min|plan-fonts)\.js$/.test(new URL(request.url()).pathname)) vendorRequests.push(request.url());
  });
  let releaseFont;
  const fontGate = new Promise(resolve => { releaseFont = resolve; });
  const fontPattern = '**/vendor/plan-fonts.js*';
  const holdAndFailFont = async route => { await fontGate; await route.abort('failed'); };
  await page.route(fontPattern, holdAndFailFont);
  try {
    await page.goto(base + '?program=furniture&level=basic&pace=light#selected', { waitUntil: 'load' });
    await selected(page, 'furniture');
    assert(vendorRequests.length === 0, 'PDF library and fonts are not fetched before a download is requested');
    const fontRequest = page.waitForRequest(request => /\/vendor\/plan-fonts\.js$/.test(new URL(request.url()).pathname));
    await page.locator('#downloadPlan').click();
    await fontRequest;
    assert(await page.locator('#downloadPlan').isDisabled(), 'PDF action is disabled while its assets are being prepared');
    assert((await page.locator('#downloadPlan').innerText()).trim() === 'Готовлю PDF…', 'PDF preparation state is visible');
    assert(vendorRequests.length === 2 && vendorRequests.every(url => new URL(url).origin === new URL(base).origin), 'Only same-origin PDF library and font assets are requested');
    await screenshot(page, width, 'pdf-preparing', '.plan-save');
    releaseFont();
    await page.waitForFunction(() => !document.querySelector('#downloadPlan').disabled && document.querySelector('#planDownloadStatus').textContent === 'Не удалось создать PDF. Проверь соединение и попробуй ещё раз.');
    assert(await page.locator('#planDownloadStatus').isVisible(), 'Failed preparation gives the visitor a persistent visible retry instruction');
    assert((await page.locator('#downloadPlan').innerText()).trim() === 'Скачать мой план · PDF ↓', 'Failed preparation restores the enabled download action');
    await screenshot(page, width, 'pdf-retry', '.plan-save');
    await page.unroute(fontPattern, holdAndFailFont);
    await downloadPlan(page, width, 'retry');
    assert(errors.length === 0, 'Recoverable PDF preparation failure causes no unhandled JavaScript error');
  } finally {
    releaseFont();
    await page.close();
  }
}
async function assertIdea(page, expected, excluded) {
  assert(await page.locator('#projectIdea').inputValue() === expected, 'Optional idea belongs to the selected program');
  const message = await page.locator('#contactMessage').inputValue();
  const body = new URL(await page.locator('#contactMentor').getAttribute('href')).searchParams.get('body');
  assert(body === message, 'Contact draft and email remain consistent after idea edits');
  if (expected) assert(message.includes(expected), 'Contact draft includes the optional idea');
  if (excluded) assert(!message.includes(excluded), 'Contact draft does not include another program’s idea');
  const storage = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
  for (const idea of [expected, excluded].filter(Boolean)) {
    assert(!decodeURIComponent(page.url()).includes(idea) && !storage.includes(idea), 'Optional idea is not persisted in the URL or browser storage');
  }
}
async function conversionFlow(page, width) {
  const furnitureIdea = 'Мой тестовый проект: кресло для чтения у окна, тёплое дерево и мягкая спинка.';
  const bookIdea = 'Мой тестовый проект: короткая книга о бумажном городе для семейного чтения.';
  await chooseQuiz(page, { goal: 'visual', interest: 'furniture', level: 'zero', pace: 'light' });
  await selected(page, 'furniture');
  await contactNavigation(page, width);
  assert(await page.locator('#projectIdea').getAttribute('maxlength') === '240', 'Optional idea has a short, explicit limit');
  const committedURL = page.url();
  await page.locator('#projectIdea').fill(furnitureIdea);
  await assertIdea(page, furnitureIdea, bookIdea);
  assert(page.url() === committedURL, 'Writing an optional idea leaves the shared URL unchanged');
  const starter = page.locator('#starterPack');
  if (!(await starter.evaluate(el => el.open))) await starter.locator('summary').click();
  const template = (await page.locator('#starterTemplate').innerText()).trim();
  assert((template.match(/^\d+\.\s/gm) || []).length === 3, 'Starter template contains exactly three numbered prompts');
  await page.evaluate(() => navigator.clipboard.writeText('qa-before-starter'));
  await page.locator('#copyStarter').click();
  await page.waitForFunction(async expected => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n') === expected, template);
  const furniturePlan = await downloadPlan(page, width, 'committed');
  assert(furniturePlan.includes(normalizePdfText(furnitureIdea)), 'Plan download includes the optional idea for its program');
  const committedMessage = await page.locator('#contactMessage').inputValue();
  await page.locator('#levels [data-level="basic"]').click();
  await page.locator('#paces [data-pace="deep"]').click();
  assert(!(await page.locator('#results').isVisible()), 'Draft quiz edits invalidate the old recommendation');
  assert(page.url() === committedURL && await page.locator('#contactMessage').inputValue() === committedMessage, 'Draft quiz edits do not rewrite the committed contact payload');
  const draftPlan = await downloadPlan(page, width, 'after-draft');
  assert(draftPlan === furniturePlan, 'Unsubmitted quiz answers do not alter the downloaded plan');
  await chooseQuiz(page, { goal: 'visual', interest: 'books', level: 'zero', pace: 'balanced' });
  await selected(page, 'books');
  await assertIdea(page, '', furnitureIdea);
  await page.locator('#projectIdea').fill(bookIdea);
  await assertIdea(page, bookIdea, furnitureIdea);
  const bookPlan = await downloadPlan(page, width, 'committed');
  assert(bookPlan.includes(normalizePdfText(bookIdea)) && !bookPlan.includes(normalizePdfText(furnitureIdea)), 'Book plan includes only its own idea');
  await screenshot(page, width, 'book-offer', '#selected');
  await revealTarget(page, '#programList');
  if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
  await page.locator('#programList [data-program="furniture"]').click();
  await selected(page, 'furniture');
  await assertIdea(page, furnitureIdea, bookIdea);
  await page.locator('#programList [data-program="books"]').click();
  await selected(page, 'books');
  await assertIdea(page, bookIdea, furnitureIdea);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await selected(page, 'books');
  await assertIdea(page, '', bookIdea);
}
async function comparison(page, { width, captureStage } = {}) {
  const cards = page.locator('#recommendationList .program');
  const candidates = await ids(cards);
  assert(candidates.length >= 1 && candidates.length <= 3 && new Set(candidates).size === candidates.length, 'At most three distinct recommendations');
  const names = await cards.locator('.program-name').allTextContents();
  await page.locator('#compareToggle').click();
  assert(await page.locator('#comparison').isVisible(), 'Compare button opens the comparison');
  assert(await page.locator('#compareToggle').getAttribute('aria-expanded') === 'true', 'Comparison expanded state is announced');
  const columns = await page.locator('#comparisonTable thead th').allTextContents();
  assert(columns.length === names.length + 1, 'Comparison has one column per suggested program');
  assert(columns.slice(1).every((text, i) => text.includes(names[i].trim())), 'Comparison headings match current recommendations');
  const rowLabels = await page.locator('#comparisonTable tbody th').allTextContents();
  for (const label of ['Выбирай, если', 'Результат', 'Срок', 'Для старта', 'Твоё время, не требование курса', 'Стоимость']) {
    assert(rowLabels.some(text => text.includes(label)), `Comparison explains ${label}`);
  }
  for (const row of await page.locator('#comparisonTable tbody tr').all()) {
    assert(await row.locator('td').count() === candidates.length, 'Each comparison row covers every candidate');
  }
  await noOverflow(page, 'comparison open');
  if (captureStage) {
    await page.locator('#comparison').screenshot({ path: `${artifacts}/ai-path-${width}-${captureStage}.png`, animations: 'disabled',
      style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  }
  await page.locator('#compareToggle').click();
  assert(!(await page.locator('#comparison').isVisible()), 'Comparison can be collapsed');
}
async function websiteChoice(page, width) {
  // Start with the visitor's goal rather than an existing program URL or catalogue filter.
  await page.locator('#goals [data-goal="build"]').click();
  assert(sameMembers(await ids(page.locator('#programList .program')), programIds), 'Website goal retains the complete 24-program catalogue');
  const choices = page.locator('#interests [data-interest]');
  const interests = await choices.evaluateAll(elements => elements.map(el => el.dataset.interest));
  assert(sameMembers(interests, groups.build) && await page.locator('#interests [data-interest="designlab"]').isVisible(), 'Site, program or game goal exposes Design Lab alongside development and Vibe Coding');
  await page.locator('#interests [data-interest="build"]').click();
  await page.locator('#levels [data-level="basic"]').click();
  await page.locator('#paces [data-pace="light"]').click();
  await page.locator('#showRecommendation').focus();
  await page.keyboard.press('Enter');
  await selected(page, 'build');
  const webPrograms = ['build', 'designlab', 'vibe'];
  assert((await ids(page.locator('#recommendationList .program'))).join('|') === webPrograms.join('|'), 'A website goal compares exactly development, interactive design and Vibe Coding');
  const names = await page.locator('#recommendationList .program .program-name').allTextContents();
  assert(names.length === 3 && new Set(names.map(text => text.trim())).size === 3, 'Three website choices keep distinct program names');
  await comparison(page, { width, captureStage: 'website-choice-comparison' });

  for (const [index, id] of webPrograms.entries()) {
    await page.locator(`#recommendationList [data-program="${id}"]`).focus();
    await page.keyboard.press('Enter');
    await selected(page, id);
    assert((await page.locator('#selTitle').innerText()).trim() === names[index].trim(), `Website comparison switches to the named plan: ${id}`);
    const route = new URL(page.url());
    assert(route.searchParams.get('level') === 'basic' && route.searchParams.get('pace') === 'light' && route.hash === '#selected', `Website choice retains experience and desired weekly time: ${id}`);
    assert((await ids(page.locator('#recommendationList .program'))).join('|') === webPrograms.join('|'), 'Switching a website plan keeps the other two comparison choices available');
    await revealTarget(page, '#selected-readiness');
    assert(await page.locator('#selReadiness').isVisible() && await page.locator('#selCore').isVisible() && await page.locator('#selExtra').isVisible(), `Readiness and core versus optional scope are readable together: ${id}`);
    await noOverflow(page, 'website readiness ' + id + ' ' + width);
    if (width === 390) {
      await page.locator('#selected-readiness').screenshot({ path: `${artifacts}/ai-path-${width}-website-readiness-${id}.png`, animations: 'disabled',
        style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
    }
    if (width === 1440) await downloadPlan(page, width, 'website-choice', { minPages: id === 'vibe' ? 2 : 1 });
  }
}
async function preservedContent(page, complete) {
  assert(await page.locator('#examples article.project').count() === 8, 'Eight source-backed project cards');
  assert(await page.locator('#comics article.project').count() === 3, 'Three existing comic examples');
  assert(await page.locator('#furniture article.project').count() === 3, 'Three source-backed LUMA 01 views');
  assert(await page.locator('#frontier .frontier-card').count() === 4, 'Four official lab pathways');
  assert(await page.locator('#frontier a[href*="openai.com"]').count() >= 1, 'Official OpenAI route linked');
  assert(await page.locator('#frontier a[href*="anthropic.com"]').count() >= 1, 'Official Anthropic route linked');
  assert(await page.locator('#nbGrid .nb-card').count() === 6, 'Featured ML notebooks visible');
  await revealTarget(page, '#research');
  if (complete) {
    await page.locator('#nbFilters [data-nbcat="nlp"]').click();
    assert(await page.locator('#nbGrid .nb-card').count() === 10, 'Ten NLP notebooks after filtering');
    await page.locator('#nbFilters [data-nbcat="all"]').click();
    await page.locator('#nbSeeAll').click();
    const links = await page.locator('#nbGrid .nb-card').evaluateAll(elements => elements.map(a => a.href));
    assert(links.length === 24 && new Set(links).size === 24, 'All 24 notebook links are unique');
    assert(links.every(url => url.startsWith('https://github.com/safal207/students/blob/')), 'Notebook links preserve the source archive');
  }
  const galleries = page.locator('#examples .project-shot, #comics .project-shot, #furniture .project-shot');
  for (const button of await galleries.all()) {
    await revealTarget(page, button);
    await button.scrollIntoViewIfNeeded();
    await button.locator('img').evaluate(img => img.decode());
    await button.click();
    assert(await page.locator('#projectLightbox').evaluate(dialog => dialog.open), 'Gallery opens on click');
    await page.locator('#galleryImage').evaluate(img => img.decode());
    await page.keyboard.press('Escape');
    assert(!(await page.locator('#projectLightbox').evaluate(dialog => dialog.open)), 'Gallery closes with Escape');
    assert(await button.evaluate(el => document.activeElement === el), 'Gallery returns keyboard focus');
  }
  // Covers new result/catalog art as well as the preserved project images.
  for (const img of await page.locator('img:visible').all()) {
    await img.scrollIntoViewIfNeeded();
    await img.evaluate(el => el.decode());
    assert(await img.evaluate(el => el.naturalWidth > 0), 'Visible image decodes successfully');
  }
  await noOverflow(page, 'all images decoded');
}
async function awakeningScreenshots(page, width) {
  await revealTarget(page, '#awakening');
  const card = page.locator('#awakening');
  const source = 'https://github.com/safal207/Awakening/tree/e7d816954daf4341710bfc554ca27d49a754a20b';
  const shots = card.locator('button[data-shot]');
  assert(sameMembers(await shots.evaluateAll(items => items.map(item => item.dataset.shot)), ['city-day', 'city-park', 'city-night'].map(name => `assets/awakening/${name}.webp`)), 'Game case exposes three distinct views of the upgraded build');
  assert((await card.innerText()).includes('alpha') && await card.locator('a.link').getAttribute('href') === source, 'Game case names its development status and links to the exact pictured build');
  for (const button of await shots.all()) {
    await button.locator('img').evaluate(image => image.decode());
    assert(await button.getAttribute('data-shot-source') === source, 'Each new screenshot retains the exact source revision');
    await button.focus();
    await page.keyboard.press('Enter');
    await page.locator('#galleryImage').evaluate(image => image.decode());
    assert(await page.locator('#projectLightbox').evaluate(dialog => dialog.open) && await page.locator('#galleryImage').getAttribute('src') === await button.getAttribute('data-shot'), 'Keyboard opens the chosen current game frame');
    assert(await page.locator('#gallerySource').getAttribute('href') === source && /alpha/.test(await page.locator('#galleryCaption').innerText()), 'Full frame retains its source and alpha caption');
    await page.keyboard.press('Escape');
    assert(await button.evaluate(el => document.activeElement === el), 'Closing the frame returns focus to its own thumbnail');
  }
  await card.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await noOverflow(page, 'updated Awakening case ' + width);
  await card.screenshot({ path: `${artifacts}/ai-path-${width}-awakening.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  await card.locator('#chooseAwakening').click();
  await selected(page, 'game');
  assert(await page.locator('#selImage').getAttribute('src') === 'assets/awakening/city-day.webp' && /alpha/.test(await page.locator('#selImageCaption').innerText()), 'Game plan shows the same current build with its development status');
  assert(await page.locator('#selRefs a').first().getAttribute('href') === source, 'Game plan points to the source matching its new screenshot');
}
async function booksRoute(page, width) {
  await chooseQuiz(page, { goal: 'visual', interest: 'books', level: 'zero' });
  await selected(page, 'books');
  assert((await page.locator('#selTitle').innerText()).trim() === 'Книга с ИИ и Amazon KDP', 'Book route has the intended program title');
  assert((await ids(page.locator('#recommendationList .program'))).join('|') === 'books|comics|create', 'Book interest recommends the book route followed by comics and video');
  assert(!(await page.locator('#selPreview').isVisible()), 'Book route does not reuse the previous furniture image as a book cover');
  await contact(page);
  const message = await page.locator('#contactMessage').inputValue();
  assert(message.includes('Книга с ИИ и Amazon KDP') && message.includes('program=books'), 'Book contact draft preserves the book title and shared route');
  assert(await page.locator('#books a[href="https://www.amazon.com/dp/B0HJ3XHBZ2"]').count() >= 1, 'Book example links to the provided Amazon listing');
  for (const [topic, label] of [['G200672390', 'AI content policy'], ['G200673300', 'supported languages']]) {
    assert(await page.locator(`#books a[href="https://kdp.amazon.com/en_US/help/topic/${topic}"]`).count() >= 1, `Book requirements link to official KDP ${label}`);
  }
  assert(await page.locator('#books img').count() === 0, 'Book section does not invent a cover image');
  await screenshot(page, width, 'books', '#books');
  await page.locator('#books [data-start-track="books"]').click();
  await selected(page, 'books');
  assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), 'Book quick start focuses the selected program');
}
async function vibeRoute(page, width) {
  await page.goto(base + '?program=vibe&level=project&pace=deep#selected', { waitUntil: 'domcontentloaded' });
  await selected(page, 'vibe');
  assert(await page.locator('#selSteps li').count() === 16, 'Vibe Coding has sixteen steps');
  await curriculumPresentation(page, width, 'vibe');
  if (width === 1440) await downloadPlan(page, width, 'sixteen-modules', { minPages: 2 });
  await revealTarget(page, '#vibe');
  const courseLink = page.locator('#vibe').getByRole('link', { name: 'Изучить 16 модулей ↗', exact: true });
  assert(await courseLink.count() === 1, 'Course linked from home');
  await schoolLink(page, courseLink, 'vibe-coding/', committedContext(page.url()), 'Detailed Vibe curriculum link');
  await noOverflow(page, 'vibe-deep-link-' + width);

  const course = await page.goto(base + 'vibe-coding/', { waitUntil: 'domcontentloaded' });
  assert(course?.status() === 200, 'Course published on local server');
  assert(await page.locator('#modules .module').count() === 16, 'Sixteen curriculum modules');
  await page.locator('#filters [data-area="engineering"]').click();
  assert(await page.locator('#modules .module:visible').count() === 6, 'Engineering modules filter');
  await page.locator('#filters [data-area="all"]').click();
  assert(await page.locator('#modules .module:visible').count() === 16, 'All modules after reset');
  await page.locator('#modules .module').first().locator('summary').click();
  assert(await page.locator('#modules .module').first().locator('details').evaluate(el => el.open), 'Native accordion');
  await noOverflow(page, 'vibe-course-' + width);
  await screenshot(page, width, 'vibe-course', '#curriculum');

  const crm = await page.goto(base + 'vibe-coding/crm-demo.html', { waitUntil: 'domcontentloaded' });
  assert(crm?.status() === 200, 'CRM published on local server');
  assert((await page.locator('#leadCount').innerText()) === '5', 'Five fictional leads loaded');
  await page.locator('#leadLabel').fill('Демо-новый');
  await page.locator('#leadNext').fill('Проверить прототип');
  await page.locator('#leadForm button[type="submit"]').click();
  assert((await page.locator('#leadCount').innerText()) === '6', 'Add fictional lead');
  assert(await page.locator('#rows tr').count() === 6, 'Table refresh');
  await page.locator('#rows select').first().selectOption('won');
  assert((await page.locator('#activeCount').innerText()) === '4', 'Terminal stage excluded from active');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export').click();
  const csv = await downloadPromise;
  assert(csv.suggestedFilename() === 'ai-path-demo-crm.csv', 'Safe CSV export filename');
  await page.locator('#reset').click();
  assert((await page.locator('#leadCount').innerText()) === '5', 'Reset to synthetic seed');
  await noOverflow(page, 'vibe-crm-' + width);
  await screenshot(page, width, 'vibe-crm', '#tableTitle');

  await page.goto(base + '?program=vibe#selected', { waitUntil: 'domcontentloaded' });
  await selected(page, 'vibe');
  assert(await page.locator('#programList .program').count() === programIds.length, 'Existing catalog preserved');
}

async function program3dContract(page, width) {
  // Renderer pixels are verified by the two scene repositories. This fixture isolates
  // the school's cross-origin iframe lifecycle without depending on a remote deploy.
  const pattern = /https:\/\/safal207\.github\.io\/(room-control-studio|quiet-hours-sanctuary)\/preview\.html/;
  const handler = route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><p>Preview message fixture</p><script>window.lastActive=null;addEventListener("message",e=>{if(e.data?.type==="designlab:visibility")window.lastActive=e.data.active});</script></body></html>' });
  await page.route(pattern, handler);
  const panel = page.locator('#program3d');
  assert(await panel.isVisible(), 'Selected Design Lab includes 3D panel');
  assert(await panel.locator('iframe').count() === 0, '3D is not loaded before a deliberate action');
  await panel.locator('[data-program-scene="temple"]').click();
  assert((await panel.locator('#program3dPoster').getAttribute('src')).endsWith('temple-3d-preview.png'), 'Temple tab changes real model poster');
  assert(await panel.locator('iframe').count() === 0, 'Tab selection alone does not load WebGL');
  for (const [milestone, week] of [['light',4],['interaction',5],['publish',6]]) {
    await panel.locator(`[data-program-milestone="${milestone}"]`).click();
    assert(await panel.locator('#program3dWeek').getAttribute('href') === '#designlab-week-' + week, 'Preview task connects to the correct curriculum week');
    assert(await page.locator('#designlab-week-' + week).count() === 1, 'Preview week has a real plan destination');
  }
  const frameNavigation = page.waitForEvent('framenavigated', {predicate: candidate => pattern.test(candidate.url()), timeout:15000});
  await panel.locator('#program3dPlay').click();
  assert(await panel.locator('iframe').count() === 1, 'Only one frame is created');
  if (width <= 760) assert((await panel.locator('#program3dStage').boundingBox()).height >= 380, 'Live mobile 3D reserves space for controls');
  assert(await panel.locator('iframe').getAttribute('referrerpolicy') === 'strict-origin', 'Preview can identify its parent origin for readiness');
  const child = await frameNavigation;
  assert(Boolean(child), 'Preview frame loaded');
  await child.waitForLoadState('domcontentloaded');
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', { origin:'https://untrusted.example', source:document.querySelector('#program3dFrame iframe').contentWindow, data:{type:'designlab:preview-ready'} }));
    window.dispatchEvent(new MessageEvent('message', { origin:'https://safal207.github.io', source:window, data:{type:'designlab:preview-ready'} }));
  });
  assert(await panel.locator('#program3dStage').getAttribute('aria-busy') === 'true', 'Wrong origin or source cannot mark a preview ready');
  await child.evaluate(() => parent.postMessage({type:'designlab:preview-ready'}, '*'));
  await page.waitForFunction(() => document.querySelector('#program3dFrame').classList.contains('is-ready'));
  assert(await panel.locator('#program3dPoster').isHidden(), 'Verified child readiness reveals the model');
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
  // Chromium may suspend rAF inside an offscreen iframe; poll the received
  // visibility message with a timer so the assertion does not depend on rAF.
  await child.waitForFunction(() => window.lastActive === false, null, {polling:100});
  await panel.locator('#program3dStage').scrollIntoViewIfNeeded();
  await child.waitForFunction(() => window.lastActive === true, null, {polling:100});
  await child.evaluate(() => parent.postMessage({type:'designlab:preview-error'}, '*'));
  await page.waitForFunction(() => !document.querySelector('#program3dFrame iframe'));
  assert(await panel.locator('#program3dPoster').isVisible(), 'Failure restores the actual model poster');
  assert((await panel.locator('#program3dPlay').innerText()).includes('Повторить'), 'Failure has an actionable retry');
  await panel.locator('#program3dPlay').click();
  assert(await panel.locator('iframe').count() === 1, 'Retry creates a single new iframe');
  await panel.locator('[data-program-scene="temple"]').click();
  assert(await panel.locator('iframe').count() === 0, 'Switching model disposes the previous frame');
  await panel.locator('#program3dPlay').click();
  await panel.locator('#program3dStop').click();
  assert(await panel.locator('iframe').count() === 0, 'Stop cancels loading and removes the frame');
  await panel.locator('#program3dPlay').click();
  if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
  await page.locator('#programList [data-program="build"]').click();
  await selected(page, 'build');
  assert(await panel.isHidden() && await panel.locator('iframe').count() === 0, 'Another program restores its normal plan and disposes 3D');
  await page.locator('#programList [data-program="designlab"]').click();
  await selected(page, 'designlab');
  await panel.locator('[data-program-scene="room"]').click();
  await panel.locator('#program3dPoster').evaluate(async img => { img.loading='eager'; await img.decode(); });
  if (width <= 760) {
    const bounds = await panel.locator('#program3dStage').boundingBox();
    assert(Math.abs(bounds.width / bounds.height - 1.5) < .02, 'Mobile poster uses its natural ratio without empty bands');
  }
  await page.waitForFunction(() => !document.querySelector('#toast')?.classList.contains('show'));
  await screenshot(page, width, 'model-and-plan', '#program3d');
  await noOverflow(page, '3D model and study plan ' + width);
  await page.unroute(pattern, handler);
}

async function designLabRoute(page, width) {
  await chooseQuiz(page, { goal: 'visual', interest: 'designlab', level: 'zero' });
  await selected(page, 'designlab');
  assert((await page.locator('#selTitle').innerText()).trim() === 'Design Lab — интерактивные сайты', 'Design Lab program title');
  assert((await ids(page.locator('#recommendationList .program'))).join('|') === 'designlab|build|vibe', 'Design Lab recommends the other two website-building paths');
  assert(await page.locator('#selSteps li').count() === 6, 'Design Lab includes six learning stages');
  assert((await page.locator('#selOutcome').innerText()).includes('Один собственный'), 'Learning outcome is one student project');
  await program3dContract(page, width);
  assert(await page.locator('#design-lab article.project').count() === 4, 'Four separate teaching examples');
  const demos = await page.locator('#design-lab .design-lab-visual').evaluateAll(items => items.map(a => a.href));
  assert(demos.length === 4 && new Set(demos).size === 4, 'Teaching demo links are distinct');
  assert(await page.locator('#design-lab .design-lab-skill').count() === 4, 'Every example explains the skill taught');
  const lesson = page.locator('#transformation-lab');
  await revealTarget(page, lesson);
  await lesson.scrollIntoViewIfNeeded();
  await lesson.locator('[data-lesson-step="1"]').click();
  assert(await lesson.getAttribute('data-step') === '1', 'The lesson visibly separates the same image layers');
  assert((await lesson.locator('#lesson-summary').innerText()).includes('слои раздвинуты'), 'The separation is explained');
  await lesson.locator('[data-lesson-step="2"]').click();
  assert(await lesson.locator('[data-lesson-layer="0"]').getAttribute('src') === 'assets/design-lab/mist-0.svg', 'Reassembly actually changes artwork palette');
  await lesson.locator('#lesson-foreground').click();
  assert(await lesson.locator('[data-lesson-layer="4"]').isHidden(), 'Removing foreground changes the result');
  assert((await lesson.locator('#lesson-summary').innerText()).includes('4 из 5'), 'Layer count tracks actual visibility');
  assert(await lesson.locator('.lesson-original img').getAttribute('src') === 'assets/design-lab/composition.svg', 'Original reference stays unchanged');
  const lessonImages = await lesson.locator('img').evaluateAll(images => Promise.all(images.map(async image => {
    try { image.loading = 'eager'; await image.decode(); return image.naturalWidth > 0; } catch { return false; }
  })));
  assert(lessonImages.every(Boolean), 'Every original and transformed lesson image decodes');
  await lesson.locator('[data-lesson-palette="sunset"]').click();
  assert(await lesson.locator('[data-lesson-layer="0"]').getAttribute('src') === 'assets/design-lab/sunset-0.svg', 'Student palette control affects the image');
  await lesson.locator('#lesson-reset').click();
  assert(await lesson.getAttribute('data-step') === '0', 'Reset returns to the source');
  assert(!await lesson.locator('[data-lesson-layer="4"]').isHidden(), 'Reset restores all layers');
  assert(await page.locator('#design-lab .design-lab-process').count() === 4, 'All four examples describe their transformation');
  const cardImages = await page.locator('#design-lab .design-lab-visual img').evaluateAll(images => Promise.all(images.map(async image => {
    try { image.loading = 'eager'; await image.decode(); return image.naturalWidth > 0; } catch { return false; }
  })));
  assert(cardImages.length === 4 && cardImages.every(Boolean), 'All four project cards have actual decodable images');
  await noOverflow(page, 'Transformation lab ' + width);
  await contact(page);
  const message = await page.locator('#contactMessage').inputValue();
  assert(message.includes('Design Lab') && message.includes('program=designlab'), 'Contact draft keeps the new route');
  const plan = await downloadPlan(page, width, 'designlab');
  for (const name of ['VESPER','Layer Lab','Quiet Hours','Room Control']) assert(plan.includes(name), 'Downloaded curriculum names example ' + name);
  await screenshot(page, width, 'pdf-download', '.plan-save');
  await screenshot(page, width, 'design-lab', '#design-lab');
  await page.locator('#design-lab [data-start-track="designlab"]').click();
  await selected(page, 'designlab');
  assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), 'Design Lab CTA focuses chosen program');
  await noOverflow(page, 'Design Lab selection ' + width);
}

async function navigatorRoute(page, width) {
  // Navigator remains an ordinary choice, with no duplicate offer before the quiz.
  assert(await page.locator('.first-project-section, #navigatorStart').count() === 0, 'Standalone Navigator pitch is removed while its old fragment can remain');
  await chooseQuiz(page, { goal: 'build', interest: 'qa', level: 'basic', pace: 'light' });
  const previous = new URL(page.url());
  await chooseQuiz(page, { goal: 'explore', level: 'basic', pace: 'light' });
  await selected(page, 'explore');
  const current = new URL(page.url());
  for (const key of ['level', 'pace']) assert(current.searchParams.get(key) === previous.searchParams.get(key), `Navigator choice retains the chosen ${key}`);
  assert(Number.parseInt(await page.locator('#selDuration').innerText(), 10) === 4 && Number.parseInt(await page.locator('#selMeetings').innerText(), 10) === 4, 'Navigator details retain the four-week, four-meeting base plan');
  assert(/2 пробных/.test(await page.locator('#selOutcome').innerText()) && await page.locator('#selSteps li').count() === 4, 'Navigator retains its two trials and four learning steps');
  await revealTarget(page, '#programList');
  if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
  await page.locator('#programList [data-program="explore"]').focus();
  await page.keyboard.press('Enter');
  await selected(page, 'explore');
  assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), 'Catalogue Navigator choice focuses its plan');
  for (const key of ['level', 'pace']) assert(new URL(page.url()).searchParams.get(key) === previous.searchParams.get(key), `Catalogue Navigator choice retains ${key}`);
  await screenshot(page, width, 'navigator-plan', '#selected');
  await contact(page);
  if (width === 1440) await downloadPlan(page, width, 'navigator');
}
async function mentorExample(page, width) {
  const photo = page.locator('img#mentorPhoto');
  assert(await photo.count() === 1 && await photo.getAttribute('src') === 'assets/mentor/alexey-safonov-solvery.webp', 'Author profile uses the supplied Solvery photograph');
  assert((await photo.getAttribute('alt') || '').includes('Алексей Сафонов'), 'Author photograph has a meaningful name');
  await photo.evaluate(async image => { image.loading = 'eager'; await image.decode(); });
  assert(await photo.evaluate(image => image.naturalWidth === 425 && image.naturalHeight === 531), 'Author photograph decodes at its original portrait dimensions');
  assert(await page.locator('#mentor a[href="https://solvery.io/ru/mentor/5295"]').count() >= 1, 'Author card retains its verified Solvery profile link');
  await page.locator('#mentor .mentor-card').screenshot({ path: `${artifacts}/ai-path-${width}-mentor-profile.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  const certificates = page.locator('#mentor-certificates');
  const certificateSpecs = [
    ['neural-networks', 'Data Science и нейронные сети', '2020-12-11', '11 декабря 2020 года'],
    ['computer-vision', 'Data Science и компьютерное зрение', '2020-11-28', '28 ноября 2020 года']
  ];
  assert(await certificates.locator('article.mentor-certificate').count() === 2, 'Author section contains exactly the two supplied certificates');
  for (const [id, title, date, captionDate] of certificateSpecs) {
    const card = certificates.locator(`[data-certificate="${id}"]`);
    const trigger = card.locator('button.project-shot');
    const thumbnail = trigger.locator('img');
    const prefix = `assets/mentor/certificates/${id}`;
    assert((await card.locator('h4').innerText()).trim() === title && await card.locator('time').getAttribute('datetime') === date, `Certificate identifies its actual subject and issue date: ${id}`);
    assert(await thumbnail.getAttribute('src') === prefix + '.webp' && await thumbnail.getAttribute('loading') === 'lazy', `Certificate has its own lazy thumbnail: ${id}`);
    assert((await thumbnail.getAttribute('alt') || '').includes(title), `Certificate thumbnail has a subject-specific accessible description: ${id}`);
    await thumbnail.scrollIntoViewIfNeeded();
    await thumbnail.evaluate(image => image.decode());
    assert(await thumbnail.evaluate(image => image.naturalWidth > 0 && image.naturalHeight > image.naturalWidth), `Certificate thumbnail decodes as a portrait document: ${id}`);
    const pdf = card.locator('.mentor-certificate-copy a');
    assert(await pdf.getAttribute('href') === prefix + '.pdf', `Certificate links directly to its local original PDF: ${id}`);
    const pdfURL = new URL(await pdf.getAttribute('href'), base);
    assert(pdfURL.origin === new URL(base).origin, 'Certificate verification only requests the local acceptance server');
    const response = await fetch(pdfURL);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert(response.status === 200 && /application\/pdf/i.test(response.headers.get('content-type') || '') && bytes.subarray(0, 5).toString('ascii') === '%PDF-' && bytes.length > 1000, `Original certificate is available as PDF bytes rather than an HTML placeholder: ${id}`);
    await trigger.focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#projectLightbox').evaluate(dialog => dialog.open), `Keyboard opens the certificate viewer: ${id}`);
    const fullImage = page.locator('#galleryImage');
    assert(await fullImage.getAttribute('src') === prefix + '-full.webp', `Viewer opens the matching full-resolution certificate: ${id}`);
    await fullImage.evaluate(image => image.decode());
    assert((await page.locator('#galleryTitle').innerText()).includes(title), `Viewer names the selected certificate: ${id}`);
    const caption = await page.locator('#galleryCaption').innerText();
    assert(caption.includes('Сафонов Алексей Андреевич') && caption.includes('Университет искусственного интеллекта') && caption.includes(captionDate), `Certificate caption preserves the author, issuer and date: ${id}`);
    assert(await page.locator('#gallerySource').getAttribute('href') === prefix + '.pdf' && (await page.locator('#gallerySource').innerText()).trim() === 'Открыть PDF ↗', `Viewer offers the corresponding original PDF: ${id}`);
    assert(await page.locator('#galleryClose').getAttribute('aria-label') === 'Закрыть изображение', 'Shared viewer has an accurate close-button label');
    await noOverflow(page, 'certificate viewer ' + id + ' ' + width);
    if (width === 390) await page.screenshot({ path: `${artifacts}/ai-path-${width}-certificate-${id}-lightbox.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    assert(!(await page.locator('#projectLightbox').evaluate(dialog => dialog.open)) && await trigger.evaluate(button => document.activeElement === button), `Escape closes the certificate and restores keyboard focus: ${id}`);
  }
  await noOverflow(page, 'mentor certificates ' + width);
  await certificates.screenshot({ path: `${artifacts}/ai-path-${width}-mentor-certificates.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  const documents = page.locator('#mentor-documents');
  const documentSpecs = [
    { id: 'appreciation', title: 'Благодарность Университета ИИ', extension: 'pdf', sourceLabel: 'Открыть PDF ↗', facts: ['Университет искусственного интеллекта', 'образовательных материалов'] },
    { id: 'diploma', title: 'Диплом о высшем образовании', extension: 'jpg', sourceLabel: 'Открыть фото ↗', facts: ['Владимирский государственный университет', '2010', 'Информатик-экономист', 'Прикладная информатика в экономике'] }
  ];
  assert(await documents.locator('article.mentor-certificate').count() === 2, 'Author section includes the supplied appreciation document and diploma');
  for (const { id, title, extension, sourceLabel, facts } of documentSpecs) {
    const card = documents.locator(`[data-mentor-document="${id}"]`);
    const trigger = card.locator('button.project-shot');
    const thumbnail = trigger.locator('img');
    const prefix = `assets/mentor/documents/${id}`;
    const cardText = await card.innerText();
    assert((await card.locator('h4').innerText()).trim() === title && facts.every(fact => cardText.includes(fact)), `Document card names its verified subject, issuer and relevant qualification: ${id}`);
    assert(await thumbnail.getAttribute('src') === prefix + '.webp' && await thumbnail.getAttribute('loading') === 'lazy' && (await thumbnail.getAttribute('alt') || '').includes('Сафонов'), `Document has its own lazy preview with an accessible owner description: ${id}`);
    await thumbnail.scrollIntoViewIfNeeded();
    await thumbnail.evaluate(image => image.decode());
    assert(await thumbnail.evaluate(image => image.naturalWidth > 0 && image.naturalHeight > 0), `Document thumbnail decodes successfully: ${id}`);
    const original = card.locator('.mentor-certificate-copy a');
    const sourcePath = prefix + '.' + extension;
    assert(await original.getAttribute('href') === sourcePath && (await original.innerText()).trim() === sourceLabel, `Document exposes the original in its actual format: ${id}`);
    const sourceURL = new URL(await original.getAttribute('href'), base);
    assert(sourceURL.origin === new URL(base).origin, 'Original document verification stays on the local acceptance server');
    const response = await fetch(sourceURL);
    const bytes = Buffer.from(await response.arrayBuffer());
    const validFormat = extension === 'pdf'
      ? /application\/pdf/i.test(response.headers.get('content-type') || '') && bytes.subarray(0, 5).toString('ascii') === '%PDF-'
      : /image\/jpeg/i.test(response.headers.get('content-type') || '') && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    assert(response.status === 200 && validFormat && bytes.length > 1000, `Original document is available as actual ${extension.toUpperCase()} bytes: ${id}`);
    await trigger.focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#projectLightbox').evaluate(dialog => dialog.open), `Keyboard opens the document viewer: ${id}`);
    const fullImage = page.locator('#galleryImage');
    assert(await fullImage.getAttribute('src') === prefix + '-full.webp' && (await page.locator('#galleryTitle').innerText()).trim() === title, `Viewer opens and names the matching complete document: ${id}`);
    await fullImage.evaluate(image => image.decode());
    const caption = await page.locator('#galleryCaption').innerText();
    assert(caption.includes('Сафонов Алексей Андреевич') && facts.every(fact => caption.includes(fact)), `Document caption preserves the verified owner and document facts: ${id}`);
    assert(await page.locator('#gallerySource').getAttribute('href') === sourcePath && (await page.locator('#gallerySource').innerText()).trim() === sourceLabel, `Viewer replaces the previous source and format label for ${id}`);
    if (id === 'appreciation') assert(!/\b(?:19|20)\d{2}\b/.test(cardText + caption) && await card.locator('time').count() === 0, 'Appreciation document is not assigned an unverified issue date');
    else assert(!/PDF/i.test(cardText + caption + sourceLabel), 'Diploma photograph is not mislabeled as a PDF');
    await noOverflow(page, 'mentor document viewer ' + id + ' ' + width);
    if (width === 390) await page.screenshot({ path: `${artifacts}/ai-path-${width}-document-${id}-lightbox.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    assert(!(await page.locator('#projectLightbox').evaluate(dialog => dialog.open)) && await trigger.evaluate(button => document.activeElement === button), `Escape closes the document and restores its trigger focus: ${id}`);
  }
  await noOverflow(page, 'mentor documents ' + width);
  await documents.screenshot({ path: `${artifacts}/ai-path-${width}-mentor-documents.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  const projectShot = page.locator('#examples .project-shot').first();
  await revealTarget(page, projectShot);
  await projectShot.focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('#projectLightbox').evaluate(dialog => dialog.open), 'Ordinary project preview still opens after viewing author documents');
  assert(await page.locator('#gallerySource').getAttribute('href') === await projectShot.getAttribute('data-shot-source') && (await page.locator('#gallerySource').innerText()).trim() === 'Исходный проект ↗', 'Project preview restores its own source and default label after a document');
  await page.keyboard.press('Escape');
  assert(await projectShot.evaluate(button => document.activeElement === button), 'Shared viewer still restores focus to an ordinary project');
  const demo = page.locator('#mentorExample');
  // Keep sticky page chrome out of tall component captures; viewport captures retain it.
  const componentStyle = '.header, .selection-dock, .toast { visibility: hidden !important; }';
  const routeBefore = page.url();
  const messageBefore = await page.locator('#contactMessage').inputValue();
  if (!(await demo.evaluate(el => el.open))) {
    await demo.locator('summary').focus();
    await page.keyboard.press('Enter');
  }
  assert(await demo.evaluate(el => el.open), 'Teaching example opens by keyboard');
  const paint = () => demo.locator('[data-mentor-demo-paint]').evaluateAll(shapes => shapes.map(shape => getComputedStyle(shape).fill));
  const initialPaint = await paint();
  assert(initialPaint.length > 0 && await demo.getAttribute('data-mentor-demo-stage') === '1', 'Teaching example starts with an actual painted first version');
  const initialLabel = await demo.locator('#mentor-demo-palette-name').innerText();
  await demo.locator('[data-mentor-demo-palette="mist"]').focus();
  await page.keyboard.press('Space');
  assert(await demo.locator('[data-mentor-demo-palette="mist"]').getAttribute('aria-pressed') === 'true', 'Palette button is keyboard-operable');
  assert(await demo.locator('#mentor-demo-palette-name').innerText() !== initialLabel, 'Prepared faulty version changes the visible label');
  assert(JSON.stringify(await paint()) === JSON.stringify(initialPaint), 'Prepared faulty version leaves the actual colors unchanged');
  await demo.locator('[data-mentor-demo-step="2"]').click();
  await demo.locator('#mentor-demo-check').click();
  assert(await demo.locator('#mentor-demo-results').isVisible(), 'Checking the first version reveals the measured result');
  assert(await demo.locator('#mentor-demo-label-result').getAttribute('data-passed') === 'true' && await demo.locator('#mentor-demo-color-result').getAttribute('data-passed') === 'false', 'First check reports the real label/color mismatch');
  await noOverflow(page, 'mentor mismatch ' + width);
  await demo.screenshot({ path: `${artifacts}/ai-path-${width}-mentor-mismatch.png`, animations: 'disabled', style: componentStyle });
  await demo.locator('[data-mentor-demo-step="3"]').click();
  assert(await demo.getAttribute('data-mentor-demo-stage') === '3', 'Fix step opens the corrected version');
  assert(JSON.stringify(await paint()) === JSON.stringify(initialPaint), 'Corrected version resets to the same initial conditions');
  await demo.locator('#mentor-demo-check').click();
  assert(!(await demo.locator('#mentor-demo-results').isVisible()) && await demo.locator('#mentor-demo-color-result').getAttribute('data-passed') === null, 'No pass or failure is invented before the visitor repeats the action');
  await demo.locator('[data-mentor-demo-palette="mist"]').click();
  assert(await demo.locator('#mentor-demo-palette-name').innerText() !== initialLabel, 'Corrected version changes the label again');
  assert(JSON.stringify(await paint()) !== JSON.stringify(initialPaint), 'Corrected version changes the actual rendered colors');
  await demo.locator('#mentor-demo-check').click();
  assert(await demo.locator('#mentor-demo-label-result').getAttribute('data-passed') === 'true' && await demo.locator('#mentor-demo-color-result').getAttribute('data-passed') === 'true', 'Repeating the same check confirms both corrected behaviors');
  await noOverflow(page, 'mentor corrected ' + width);
  await demo.screenshot({ path: `${artifacts}/ai-path-${width}-mentor-corrected.png`, animations: 'disabled', style: componentStyle });
  await demo.locator('#mentor-demo-reset').click();
  assert(await demo.getAttribute('data-mentor-demo-stage') === '1' && JSON.stringify(await paint()) === JSON.stringify(initialPaint), 'Reset restores the initial teaching example');
  assert(!(await demo.locator('#mentor-demo-results').isVisible()) && await demo.locator('#mentor-demo-color-result').getAttribute('data-passed') === null, 'Reset clears stale verification results');
  assert(page.url() === routeBefore && await page.locator('#contactMessage').inputValue() === messageBefore, 'Teaching example does not change the selected program or contact draft');
  await demo.locator('summary').click();
}

async function parentResultGallery(page, width) {
  await revealTarget(page, '#result-gallery');
  const gallery = page.locator('#result-gallery');
  const cards = gallery.locator('article.parent-result');
  assert(await cards.count() === 3, 'Parent gallery offers three concrete project results');
  const note = (await page.locator('#parentGalleryNote').innerText()).trim();
  assert(/AI-концепц/i.test(note) && /возможн.{0,20}проект/i.test(note) && /примеры для разбора/i.test(note), 'Gallery identifies future-project concept covers and the separate teaching examples');
  const examples = {
    space: 'https://safal207.github.io/room-control-studio/',
    comics: '#comics', build: 'examples/my-cosmos.html'
  };
  const previous = new URL(page.url());
  for (const [id, href] of Object.entries(examples)) {
    const card = gallery.locator(`article.parent-result[data-result="${id}"]`);
    assert(await card.count() === 1, `Parent gallery has one result for ${id}`);
    const cover = card.locator('.parent-result-cover img');
    assert(await cover.count() === 1 && await cover.getAttribute('src') === `assets/parent-gallery/${id}.webp`, `Parent result has its own cover: ${id}`);
    await cover.scrollIntoViewIfNeeded();
    await cover.evaluate(img => img.decode());
    assert(await cover.evaluate(img => img.naturalWidth > 0 && img.naturalHeight > 0), `Parent result cover actually decodes: ${id}`);
    const badge = card.locator('.parent-concept-badge');
    assert(await badge.isVisible() && /AI-концепц/i.test(await badge.innerText()) && /AI-концепц/i.test(await cover.getAttribute('alt')), `Illustrative cover carries visible and accessible provenance: ${id}`);
    if (id === 'build') await schoolLink(page, card.locator('a.parent-example'), href, committedContext(page.url()), 'Parent website example');
    else assert(await card.locator('a.parent-example').getAttribute('href') === href, `Parent result links to its real example: ${id}`);
    const process = card.locator('details.parent-process');
    const summary = process.locator('summary');
    assert(await process.locator('ol > li').count() === 3, `Parent result explains three planned project steps: ${id}`);
    if (await process.evaluate(el => el.open)) await summary.click();
    await summary.focus();
    await page.keyboard.press('Enter');
    assert(await process.evaluate(el => el.open), `Parent project process opens by keyboard: ${id}`);
    assert(await process.locator('ol').isVisible(), `Parent can read the project process: ${id}`);
    await noOverflow(page, 'parent process expanded ' + id + ' ' + width);
    await page.keyboard.press('Space');
    assert(!(await process.evaluate(el => el.open)) && await summary.evaluate(el => document.activeElement === el), `Parent process closes while retaining keyboard focus: ${id}`);
  }
  await noOverflow(page, 'parent result gallery ' + width);
  await gallery.screenshot({ path: `${artifacts}/ai-path-${width}-parent-results.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  for (const id of Object.keys(examples)) {
    const button = gallery.locator(`article.parent-result[data-result="${id}"] button[data-start-track="${id}"]`);
    assert(await button.count() === 1, `Parent result has a native program action: ${id}`);
    await button.click();
    await selected(page, id);
    assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), `Parent result selection focuses its plan: ${id}`);
    for (const key of ['level', 'pace']) assert(new URL(page.url()).searchParams.get(key) === previous.searchParams.get(key), `Parent result choice retains the chosen ${key}: ${id}`);
  }
}

async function cosmosExample(page, width) {
  const response = await page.goto(base + 'examples/my-cosmos.html', { waitUntil: 'domcontentloaded' });
  assert(response?.status() === 200, 'Interactive website example is available locally');
  assert(await page.locator('#planet-picker button[data-planet]').count() === 4, 'Space website offers four planet choices');
  const descriptions = new Set();
  const facts = new Set();
  const graphics = new Set();
  const names = { mars: 'Марс', jupiter: 'Юпитер', saturn: 'Сатурн', neptune: 'Нептун' };
  for (const [id, name] of Object.entries(names)) {
    const button = page.locator(`#planet-picker button[data-planet="${id}"]`);
    await button.focus();
    await page.keyboard.press('Enter');
    assert(await button.getAttribute('aria-pressed') === 'true' && await page.locator('#planet-picker button[aria-pressed="true"]').count() === 1, `One planet is selected by keyboard: ${id}`);
    assert((await page.locator('#planet-title').innerText()).trim() === name, `Planet choice changes the displayed title: ${id}`);
    assert(await page.locator('#planet-visual').getAttribute('data-planet') === id && (await page.locator('#planet-visual').getAttribute('aria-label')).includes(name), `Planet visual and accessible name match its choice: ${id}`);
    const description = (await page.locator('#planet-description').innerText()).trim();
    const fact = `${(await page.locator('#planet-fact-value').innerText()).trim()} ${(await page.locator('#planet-fact-label').innerText()).trim()}`;
    assert(description.length > 25 && fact.length > 5, `Planet choice has readable explanation and a concrete fact: ${id}`);
    descriptions.add(description);
    facts.add(fact);
    graphics.add(await page.locator('#planet-visual .planet').evaluate(el => getComputedStyle(el).backgroundImage));
    assert(await page.locator('#planet-visual .rings').evaluate(el => getComputedStyle(el).display !== 'none') === (id === 'saturn'), `Only Saturn has visible rings: ${id}`);
    const source = new URL(await page.locator('#planet-source').getAttribute('href'));
    assert(source.protocol === 'https:' && source.hostname.endsWith('.nasa.gov') && source.pathname.includes(id), `Planet facts link to the matching primary NASA source: ${id}`);
    await noOverflow(page, 'space website ' + id + ' ' + width);
  }
  assert(descriptions.size === 4 && facts.size === 4 && graphics.size === 4, 'All four planet choices change the actual graphic, explanation and fact');
  const theme = page.locator('#cosmos-theme');
  const before = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
  const previousPressed = await theme.getAttribute('aria-pressed');
  await theme.click();
  assert(await theme.getAttribute('aria-pressed') !== previousPressed, 'Theme button exposes its changed state');
  assert(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor) !== before, 'Theme button changes the actual page background');
  await noOverflow(page, 'space website changed theme ' + width);
  await page.screenshot({ path: `${artifacts}/ai-path-${width}-cosmos-example.png`, fullPage: true, animations: 'disabled' });
  assert(await page.locator('#cosmos-gallery-link').getAttribute('href') === '../#result-gallery', 'Example offers a direct return to the result gallery');
  const program = page.locator('#cosmos-program-link');
  assert(await program.getAttribute('href') === '../?program=build&level=zero&pace=balanced#selected', 'Example returns to its corresponding beginner program');
  await program.click();
  await selected(page, 'build');
  assert(new URL(page.url()).searchParams.get('level') === 'zero' && new URL(page.url()).searchParams.get('pace') === 'balanced', 'Example program link restores the intended beginner route');
}

async function studioImages(page, label) {
  const images = await page.locator('img').evaluateAll(elements => Promise.all(elements.map(async image => {
    try {
      image.loading = 'eager';
      await image.decode();
      return { source: image.getAttribute('src'), decoded: image.naturalWidth > 0 && image.naturalHeight > 0, alt: image.hasAttribute('alt') };
    } catch {
      return { source: image.getAttribute('src'), decoded: false, alt: image.hasAttribute('alt') };
    }
  })));
  assert(images.length > 0 && images.every(image => image.decoded && image.alt), `Studio imagery decodes and has explicit alternative text: ${label} ${JSON.stringify(images.filter(image => !image.decoded || !image.alt))}`);
}

async function studioVectorDownload(page, selector, filename, expectedText) {
  const event = page.waitForEvent('download');
  await page.locator(selector).click();
  const download = await event;
  assert(download.suggestedFilename() === filename, 'Studio export names the current interactive choices: ' + filename);
  const path = `${artifacts}/${filename}`;
  await download.saveAs(path);
  assert(await download.failure() === null, 'Studio vector export downloads successfully: ' + filename);
  const contents = await readFile(path, 'utf8');
  const vector = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    return { valid: doc.documentElement.localName === 'svg' && !doc.querySelector('parsererror'),
      shapes: doc.querySelectorAll('path, circle, rect, polyline').length,
      text: doc.documentElement.textContent.replace(/\s+/g, ' ').trim() };
  }, contents);
  assert(vector.valid && vector.shapes >= 2, 'Studio download is an actual SVG graphic: ' + filename);
  for (const text of expectedText) assert(vector.text.includes(text), `Studio export preserves the visible selection "${text}": ${filename}`);
}

async function floraInteraction(page, width) {
  const backgrounds = new Set();
  const palettes = new Set();
  const briefs = new Set();
  for (const mood of ['calm', 'bold', 'sunny']) {
    const button = page.locator(`#flora-mood-${mood}`);
    await button.focus();
    await page.keyboard.press(mood === 'sunny' ? 'Space' : 'Enter');
    assert(await page.locator('body').getAttribute('data-mood') === mood && await button.getAttribute('aria-pressed') === 'true', `FLORA exposes the mood selected by keyboard: ${mood}`);
    assert(await page.locator('#flora-moods button[aria-pressed="true"]').count() === 1, 'FLORA exposes exactly one selected mood');
    backgrounds.add(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor));
    palettes.add(await page.locator('#flora-live-swatches i').evaluateAll(elements => elements.map(el => getComputedStyle(el).backgroundColor).join('|')));
    briefs.add((await page.locator('#flora-brief').innerText()).trim());
    await noOverflow(page, 'FLORA mood ' + mood + ' ' + width);
  }
  assert(backgrounds.size === 3 && palettes.size === 3 && briefs.size === 3, 'FLORA moods change the rendered page, palette and written visual brief');
  const before = await page.locator('.botanical-drawing').evaluate(el => getComputedStyle(el).transform);
  await page.locator('#flora-size-space').focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('#flora-moodboard').getAttribute('data-size') === 'space' && await page.locator('#flora-size-space').getAttribute('aria-pressed') === 'true', 'FLORA scale choice updates the board and accessible state');
  assert(await page.locator('#flora-sizes button[aria-pressed="true"]').count() === 1, 'FLORA exposes exactly one selected scale');
  assert(await page.locator('.botanical-drawing').evaluate(el => getComputedStyle(el).transform) !== before && (await page.locator('#flora-brief').innerText()).includes('больше воздуха'), 'FLORA scale changes actual artwork and composition instructions');
  await studioVectorDownload(page, '#flora-download', 'flora-sunny-space-moodboard.svg', ['Тёплый полдень', 'Композиция для пространства / 02', 'Учебный проект AI PATH']);
  assert((await page.locator('#flora-download-status').innerText()).includes('Тёплый полдень'), 'FLORA announces the exported visual brief');
  await noOverflow(page, 'FLORA completed moodboard ' + width);
  await page.locator('#flora-builder').screenshot({ path: `${artifacts}/ai-path-${width}-studio-flora-interaction.png`, animations: 'disabled' });
}

async function dalInteraction(page, width) {
  const paths = new Set();
  const stops = new Set();
  const routes = { shore: ['Наедине с озером', '1 день', '6 км'], forest: ['Там, где пахнет хвоей', '2 дня', '14 км'], height: ['Чуть ближе к небу', '3 дня', '24 км'] };
  for (const [id, expected] of Object.entries(routes)) {
    const button = page.locator(`#dal-route-picker button[data-route="${id}"]`);
    await button.focus();
    await page.keyboard.press(id === 'forest' ? 'Space' : 'Enter');
    assert(await button.getAttribute('aria-pressed') === 'true' && await page.locator('#dal-route-picker button[aria-pressed="true"]').count() === 1, `ДАЛЬ exposes one route selected by keyboard: ${id}`);
    assert(await page.locator('#dal-route-detail').getAttribute('data-active-route') === id, `ДАЛЬ displays the selected route detail: ${id}`);
    for (const [index, selector] of ['#dal-route-title', '#dal-route-days', '#dal-route-distance'].entries()) {
      assert((await page.locator(selector).innerText()).trim() === expected[index], `ДАЛЬ updates the actual itinerary fact ${selector}: ${id}`);
    }
    paths.add(await page.locator('#dal-route-path').getAttribute('d'));
    assert(await page.locator('#dal-route-points circle').count() === 3 && await page.locator('#dal-route-stops li').count() === 3, `ДАЛЬ renders the route's three map points and narrative stops: ${id}`);
    stops.add((await page.locator('#dal-route-stops').innerText()).trim());
    await noOverflow(page, 'ДАЛЬ route ' + id + ' ' + width);
  }
  assert(paths.size === 3 && stops.size === 3, 'ДАЛЬ choices change the actual drawn route and its stops');
  await studioVectorDownload(page, '#dal-export', 'dal-height.svg', ['Чуть ближе к небу', '24 км']);
  assert((await page.locator('#dal-export-status').innerText()).includes('Чуть ближе к небу'), 'ДАЛЬ announces the exported current route');
  await noOverflow(page, 'ДАЛЬ exported route ' + width);
  await page.locator('#dal-routes').screenshot({ path: `${artifacts}/ai-path-${width}-studio-dal-interaction.png`, animations: 'disabled' });
}

async function moriInteraction(page, width) {
  const panel = page.locator('#mori-story');
  const initialDescription = (await page.locator('#story-description').innerText()).trim();
  const initialBackground = await page.locator('#story-visual').evaluate(el => getComputedStyle(el).backgroundImage);
  await page.locator('#mori-start').focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('#story-title').evaluate(el => document.activeElement === el), 'MORI start gives keyboard focus to the actual story');
  const paths = [
    { choices: [1, 0, 0], route: 'river', companion: 'светлячок', ending: 'grove', title: 'Сад маленьких огней' },
    { choices: [0, 1, 1], route: 'roots', companion: 'листом', ending: 'beacon', title: 'Маяк для тех, кто заблудился' }
  ];
  const backgrounds = new Set([initialBackground]);
  const endings = new Set();
  for (const story of paths) {
    assert(await panel.getAttribute('data-chapter') === '1' && await panel.getAttribute('data-ending') === '', 'MORI starts each path from a clear first chapter');
    for (const [index, choice] of story.choices.entries()) {
      const descriptionBefore = (await page.locator('#story-description').innerText()).trim();
      await page.locator(`#story-choices button[data-choice="${choice}"]`).focus();
      await page.keyboard.press(index === 1 ? 'Space' : 'Enter');
      assert(await page.locator('#story-title').evaluate(el => document.activeElement === el), 'MORI choice focuses the newly displayed chapter');
      assert((await page.locator('#story-description').innerText()).trim() !== descriptionBefore, 'MORI choice changes the actual story text');
      if (index === 0) {
        assert(await panel.getAttribute('data-chapter') === '2' && await page.locator('#story-visual').getAttribute('data-scene') === story.route, `MORI keeps the chosen ${story.route} path in its second chapter`);
        backgrounds.add(await page.locator('#story-visual').evaluate(el => getComputedStyle(el).backgroundImage));
      } else if (index === 1) {
        assert(await panel.getAttribute('data-chapter') === '3' && (await page.locator('#story-description').innerText()).toLowerCase().includes(story.companion), 'MORI carries the companion or protective leaf into its final choice');
      }
      await noOverflow(page, 'MORI chapter ' + index + ' ' + story.ending + ' ' + width);
    }
    assert(await panel.getAttribute('data-ending') === story.ending && await page.locator('#story-ending').isVisible() && await page.locator('#story-choices').isHidden(), `MORI reaches a finished, distinct ending: ${story.ending}`);
    assert((await page.locator('#ending-title').innerText()).trim() === story.title && await page.locator('#story-visual').getAttribute('data-scene') === story.ending, 'MORI ending updates the visible conclusion and scene');
    endings.add((await page.locator('#ending-description').innerText()).trim());
    await panel.screenshot({ path: `${artifacts}/ai-path-${width}-studio-mori-${story.ending}.png`, animations: 'disabled' });
    await page.locator('#story-restart').focus();
    await page.keyboard.press('Enter');
    assert(await panel.getAttribute('data-chapter') === '1' && await panel.getAttribute('data-ending') === '' && await page.locator('#story-ending').isHidden() && await page.locator('#story-choices').isVisible(), 'MORI restart clears the old ending and restores both choices');
    assert(await page.locator('#story-title').evaluate(el => document.activeElement === el) && (await page.locator('#story-description').innerText()).trim() === initialDescription, 'MORI restart restores the original story and accessible focus');
    assert(await page.locator('#story-visual').evaluate(el => getComputedStyle(el).backgroundImage) === initialBackground, 'MORI restart restores the original scene');
  }
  assert(backgrounds.size === 3 && endings.size === 2, 'MORI supports two genuinely different routes and conclusions');
}

async function studioPortfolio(page, width) {
  const previous = page.url();
  const context = committedContext(previous);
  const teaser = page.locator('#web-studio');
  assert(await teaser.count() === 1, 'Design Lab has one web-studio portfolio entrance');
  const portfolioLink = teaser.getByRole('link', { name: 'Открыть портфолио ↗', exact: true });
  assert(await portfolioLink.count() === 1, 'School teaser links directly to the portfolio');
  const portfolioURL = await schoolLink(page, portfolioLink, 'studio.html', context, 'School portfolio entrance');
  const projects = ['flora', 'mori', 'dal'];
  assert(await teaser.locator('img, a[href^="examples/"]').count() === 0, 'School portfolio entrance does not duplicate case previews');
  assert(await teaser.evaluate(el => el.closest('#portfolio') !== null), 'Portfolio entrance stays in the visible overview');
  await noOverflow(page, 'web studio teaser ' + width);
  await teaser.screenshot({ path: `${artifacts}/ai-path-${width}-web-studio-teaser.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  await portfolioLink.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(portfolioURL);
  const provenance = page.locator('#studio-provenance');
  assert(await provenance.isVisible() && /учебн/i.test(await provenance.innerText()) && /ИИ|AI[- ](?:концепц|иллюстрац|натюрморт|визуал|generated)/i.test(await provenance.innerText()), 'Portfolio visibly identifies teaching examples and AI imagery');
  assert(await page.locator('article[data-studio-project]').count() === projects.length, 'Portfolio contains three distinct worked examples');
  for (const id of projects) {
    const card = page.locator(`article[data-studio-project="${id}"]`);
    assert(await card.count() === 1, `Portfolio has one project card: ${id}`);
    await schoolLink(page, card.locator('a[data-studio-demo]'), `examples/${id}.html`, context, `Portfolio ${id} demo`);
    await schoolLink(page, card.locator('a[data-studio-program]'), '#selected', { ...context, program: 'designlab' }, `Portfolio ${id} program`);
  }
  await studioImages(page, 'portfolio ' + width);
  await noOverflow(page, 'studio portfolio ' + width);
  await page.screenshot({ path: `${artifacts}/ai-path-${width}-web-studio-portfolio.png`, fullPage: true, animations: 'disabled' });
  await schoolLink(page, page.locator('#studio-start'), '#selected', { ...context, program: 'designlab' }, 'Portfolio closing Design Lab action');
  await schoolLink(page, page.locator('#studio-build'), '#selected', { ...context, program: 'build' }, 'Portfolio closing website-development action');
  assert(/6 недел/.test(await page.locator('#studio-start').innerText()) && /8 недел/.test(await page.locator('#studio-build').innerText()), 'Closing learning choices explicitly distinguish their six- and eight-week schedules');
  if (width === 390) {
    for (const action of ['article[data-studio-project="flora"] a[data-studio-program]', '#studio-start', '#studio-build']) {
      await page.locator(action).click();
      await selected(page, action === '#studio-build' ? 'build' : 'designlab');
      assert(new URL(page.url()).pathname === new URL(base).pathname, 'Portfolio program action actually returns to the school chooser');
      await page.goto(base + 'studio.html', { waitUntil: 'domcontentloaded' });
    }
  }
  for (const id of projects) {
    const response = await page.goto(base + `examples/${id}.html`, { waitUntil: 'domcontentloaded' });
    assert(response?.status() === 200, `Portfolio example is available locally: ${id}`);
    const note = page.locator('#demo-provenance');
    assert(await note.isVisible() && /учебн/i.test(await note.innerText()) && /ИИ|AI[- ](?:концепц|иллюстрац|натюрморт|визуал|generated)/i.test(await note.innerText()), `Example visibly states teaching and imagery provenance: ${id}`);
    assert(await page.locator('a[data-demo-back]').getAttribute('href') === '../studio.html', `Example offers a direct portfolio return: ${id}`);
    assert(await page.locator('a[data-demo-program]').getAttribute('href') === '../?program=designlab&level=zero&pace=balanced#selected', `Example links to the matching beginner program: ${id}`);
    await studioImages(page, id + ' ' + width);
    await noOverflow(page, 'studio demo ' + id + ' ' + width);
    await page.screenshot({ path: `${artifacts}/ai-path-${width}-studio-${id}.png`, fullPage: true, animations: 'disabled' });
    if (width === 390) {
      if (id === 'flora') await floraInteraction(page, width);
      if (id === 'mori') await moriInteraction(page, width);
      if (id === 'dal') await dalInteraction(page, width);
      await page.locator('a[data-demo-program]').click();
      await selected(page, 'designlab');
      const programURL = new URL(page.url());
      assert(programURL.searchParams.get('level') === 'zero' && programURL.searchParams.get('pace') === 'balanced', `Example opens the intended beginner program in the school: ${id}`);
      await page.goto(base + `examples/${id}.html`, { waitUntil: 'domcontentloaded' });
      await page.locator('a[data-demo-back]').focus();
      await page.keyboard.press('Enter');
      await page.waitForURL(new URL('studio.html', base).href);
      assert(await page.locator('#studio-provenance').isVisible(), `Keyboard return restores the real portfolio: ${id}`);
    }
  }
  await page.goto(previous, { waitUntil: 'domcontentloaded' });
  const program = new URL(previous).searchParams.get('program');
  if (program) await selected(page, program);
}

async function landingSites(page, width) {
  const previous = page.url();
  const programHref = './?program=build&level=zero&pace=balanced#selected';
  const expectedPrices = { classic: [345, 360], sweet: [460, 485], fresh: [510, 535], lunch: [395, 415] };
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const learning = page.locator('#landing-learning');
  assert(await learning.count() === 1 && /лендинги и сайты/i.test(await learning.innerText()), 'School has a clear landing-page learning card');
  assert(await learning.locator('#landing-learn').getAttribute('href') === programHref, 'Landing card uses the existing beginner development program');
  await learning.scrollIntoViewIfNeeded();
  assert(await learning.locator('img').count() === 0, 'Landing learning entrance avoids repeating the café case image');
  assert(await learning.evaluate(el => el.closest('#portfolio') !== null), 'Landing learning entrance belongs to the compact portfolio overview');
  await noOverflow(page, 'landing learning card ' + width);
  await learning.screenshot({ path: `${artifacts}/ai-path-${width}-landing-learning.png`, animations: 'disabled',
    style: '.header, .selection-dock, .toast { visibility: hidden !important; }' });
  await learning.locator('#landing-learn').focus();
  await page.keyboard.press('Enter');
  await selected(page, 'build');
  assert(/лендинг/i.test(await page.locator('#selOutcome').innerText()), 'Selected course actually teaches the landing-page deliverable');
  await page.goto(base + 'studio.html#services', { waitUntil: 'domcontentloaded' });
  assert(/Рабочая версия сайта/i.test(await page.locator('#servicesTitle').innerText()), 'Portfolio explicitly offers landing-page and website development');
  const contactURL = new URL(await page.locator('#site-service-contact').getAttribute('href'));
  assert(contactURL.protocol === 'mailto:' && contactURL.pathname === 'safal0645@gmail.com', 'Development enquiry opens a draft to the existing public contact');
  assert(await page.locator('#studio-contact').getAttribute('href') === contactURL.href, 'Portfolio closing development enquiry keeps the same contact and draft as its opening service');
  assert(await page.locator('#site-service-learn').getAttribute('href') === programHref && await page.locator('#pocitel-learn').getAttribute('href') === programHref, 'Service and café case use the matching course');
  await page.locator('#services').screenshot({ path: `${artifacts}/ai-path-${width}-site-services.png`, animations: 'disabled' });
  await page.locator('#pocitel-demo').click();
  await page.waitForURL(new URL('examples/pocitel.html', base).href);
  await studioImages(page, 'Pocitel ' + width);
  assert(/учебный макет/i.test(await page.locator('#demo-provenance').innerText()), 'Café site visibly identifies its educational status');
  assert(await page.locator('.slow').count() === 0 && await page.locator('section.lesson').count() === 1, 'Café page has one teaching explanation instead of two repeated promotional sections');
  assert(await page.locator('#lesson ol > li').count() === 4, 'Single café teaching section retains all four steps from task to publication');
  assert(await page.locator('#demo-provenance details.source-menu').count() === 1, 'Original menu and its source prices remain available with the consolidated provenance');
  assert(await page.locator('[data-demo-program]').getAttribute('href') === '../?program=build&level=zero&pace=balanced#selected', 'Café example links to website development rather than a different course');
  await noOverflow(page, 'Pocitel initial ' + width);
  await page.screenshot({ path: `${artifacts}/ai-path-${width}-pocitel-hero.png`, animations: 'disabled' });
  for (const [id, [price, original]] of Object.entries(expectedPrices)) {
    const card = page.locator(`[data-id="${id}"]`);
    assert(Number(await card.getAttribute('data-price')) === price && Number(await card.getAttribute('data-base')) === original, `Pocitel preserves source-menu prices for ${id}`);
    assert((await card.locator('.price').innerText()).includes(`Выгода ${original - price} TL`), `Pocitel displays the correct saving for ${id}`);
    assert(await card.locator('[data-pairing]').getAttribute('aria-label') === `Добавить к выбору: ${await card.getAttribute('data-name')}`, `Pocitel accessible action includes its visible label and dish name: ${id}`);
  }
  assert(await page.locator('#pairing-cards .pairing:visible').count() === 4 && await page.locator('#selection-total').innerText() === '0 TL', 'Pocitel starts with four choices and an empty total');
  const first = page.locator('[data-pairing="classic"]');
  await first.focus();
  await page.keyboard.press('Space');
  assert(await first.getAttribute('aria-pressed') === 'true' && await page.locator('#selection-total').innerText() === '345 TL', 'Keyboard choice updates its pressed state and total');
  assert(await first.getAttribute('aria-label') === 'Убрать из выбора: Турецкая классика' && await first.locator('span').innerText() === 'Убрать из выбора', 'Selected pairing keeps its accessible action aligned with the visible removal label');
  await page.locator('[data-filter="fresh"]').click();
  assert(await page.locator('#pairing-cards .pairing:visible').count() === 1 && await page.locator('#selection-total').innerText() === '345 TL', 'Filtering preserves a selected item that is temporarily hidden');
  await page.locator('[data-pairing="fresh"]').click();
  assert(await page.locator('#selection-total').innerText() === '855 TL' && await page.locator('#selection-saving').innerText() === 'Выгода: 40 TL', 'Selection correctly sums combinations and source-menu savings');
  await noOverflow(page, 'Pocitel filtered selection ' + width);
  await page.locator('#pairings').screenshot({ path: `${artifacts}/ai-path-${width}-pocitel-filtered.png`, animations: 'disabled' });
  await page.locator('[data-filter="all"]').click();
  await page.locator('[data-pairing="sweet"]').click();
  await page.locator('[data-pairing="lunch"]').click();
  assert(await page.locator('#selection-total').innerText() === '1710 TL' && await page.locator('#selection-saving').innerText() === 'Выгода: 85 TL', 'All four combinations have the correct total and saving');
  await page.locator('[data-pairing="sweet"]').click();
  assert(await page.locator('#selection-total').innerText() === '1250 TL' && await page.locator('#selection-list li').count() === 3, 'Removing an item updates the selection and amount without duplicates');
  await page.locator('#clear-selection').click();
  assert(await page.locator('#selection-total').innerText() === '0 TL' && await page.locator('#clear-selection').isDisabled() && await page.locator('#selection-empty').isVisible(), 'Clear restores the empty state');
  assert(await first.evaluate(element => document.activeElement === element), 'Clear returns keyboard focus to an available choice');
  assert(await first.getAttribute('aria-label') === 'Добавить к выбору: Турецкая классика' && await first.locator('span').innerText() === 'Добавить к выбору', 'Clearing restores matching visible and accessible add labels');
  assert(await page.locator('form').count() === 0, 'Educational selection does not include a customer order submission form');
  await page.locator('#pairings').screenshot({ path: `${artifacts}/ai-path-${width}-pocitel-menu.png`, animations: 'disabled' });
  await page.locator('[data-demo-program]').click();
  await selected(page, 'build');
  await page.goto(previous, { waitUntil: 'domcontentloaded' });
  const program = new URL(previous).searchParams.get('program');
  if (program) await selected(page, program);
}

async function careerResearch(page, width) {
  const schoolPage = page;
  const browserContext = page.context();
  const previous = page.url();
  const context = { program: 'career', level: 'basic', pace: 'light' };
  await page.goto(base + '?program=build&level=basic&pace=light#programs', { waitUntil: 'domcontentloaded' });
  await page.locator('#catalogFilters [data-filter="explore"]').click();
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), groups.explore), 'The exploration menu offers both the introductory Navigator and career research');
  const card = page.locator('#programList [data-program="career"]');
  await card.locator('img').evaluate(async image => { image.loading = 'eager'; await image.decode(); });
  await card.screenshot({ path: `${artifacts}/ai-path-${width}-career-card.png`, animations: 'disabled', style: '.header, .selection-dock {visibility:hidden!important}' });
  await card.focus();
  await page.keyboard.press('Enter');
  await selected(page, 'career');
  assert(JSON.stringify(committedContext(page.url())) === JSON.stringify(context), 'Choosing career research preserves the committed preparation and pace');
  assert(Number.parseInt(await page.locator('#selDuration').innerText(), 10) === 4 && Number.parseInt(await page.locator('#selMeetings').innerText(), 10) === 4, 'Career research has a four-week, four-meeting base plan');
  if (width === 1440) {
    await chooseQuiz(page, { goal: 'explore', interest: 'career', level: 'basic', pace: 'light' });
    await selected(page, 'career');
    assert(sameMembers(await page.locator('#interests [data-interest]').evaluateAll(buttons => buttons.map(button => button.dataset.interest)), groups.explore), 'Guided exploration also distinguishes its two programs');
  }
  await screenshot(page, width, 'career-selected', '#selected');
  const entrance = page.locator('#career-research-entry');
  assert(await entrance.count() === 1, 'The program menu exposes the new career research entrance');
  await schoolLink(page, entrance, 'career-research.html', context, 'Career research menu entrance');
  await revealTarget(page, '#selRefs');
  const guide = page.locator('#selRefs').getByRole('link', { name: 'Курс и рабочая тетрадь ↗', exact: true });
  const destination = await schoolLink(page, guide, 'career-research.html', context, 'Career research plan reference');
  await schoolLink(page, page.locator('#selRefs').getByRole('link', { name: 'Открыть исследование ↗', exact: true }), 'career-research.html#researchWorkspace', context, 'Direct research-workspace reference');
  const blocked = [];
  const localOnly = async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && (url.origin !== new URL(base).origin || request.method() !== 'GET')) {
      blocked.push(request.method() + ' ' + url.href);
      await route.abort();
    } else await route.continue();
  };
  await browserContext.route('**/*', localOnly);
  let notebook;
  const notebookErrors = [];
  try {
    const popupEvent = page.waitForEvent('popup');
    await guide.focus();
    await page.keyboard.press('Enter');
    notebook = await popupEvent;
    page = notebook;
    page.on('pageerror', error => notebookErrors.push(error.message));
    await page.waitForLoadState('domcontentloaded');
    await page.waitForURL(destination);
    const workspaceURL = page.url();
    const records = page.locator('#vacancyList [data-vacancy-id]');
    assert(await page.locator('#researchWorkspace').isVisible() && await records.count() === 0, 'A fresh research workspace contains no invented vacancies');
    for (const number of [1, 2, 3]) assert(await page.locator('#direction' + number).inputValue() === '', 'Research directions start as the visitor’s own blank hypotheses');
    assert(await page.locator('#workspaceStatus').getAttribute('aria-live') === 'polite', 'Research save and clear outcomes are announced accessibly');
    await schoolLink(page, page.locator('header').getByRole('link', { name: 'План программы ↗', exact: true }), './#selected', context, 'Research workspace return to plan');
    const storageBefore = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    await screenshot(page, width, 'career-research-hero');
    const models = ['codex', 'claude', 'grok', 'deepseek', 'qwen'];
    assert(sameMembers(await page.locator('[data-tool]').evaluateAll(cards => cards.map(card => card.dataset.tool)), models) && await page.locator('[data-copy-prompt]').count() === 5, 'Research provides the five advertised model prompts');
    for (const model of models) {
      const tool = page.locator(`[data-tool="${model}"]`);
      const prompt = tool.locator('textarea[readonly]');
      const text = await prompt.inputValue();
      assert(text.length > 150 && /URL|источник/i.test(text), `The ${model} prompt asks for source-backed work and has a permanent manual-copy field`);
      await tool.locator('[data-copy-prompt]').click();
      await page.waitForFunction(async expected => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n') === expected, text);
    }
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async () => { throw new Error('Simulated clipboard denial'); } }));
    try {
      const tool = page.locator('[data-tool="codex"]');
      await tool.locator('[data-copy-prompt]').click();
      assert(await tool.locator('details').evaluate(details => details.open) && await tool.locator('textarea').evaluate(input => document.activeElement === input && input.selectionStart === 0 && input.selectionEnd === input.value.length), 'Denied clipboard access reveals and selects the real prompt for manual copying');
    } finally { await page.evaluate(() => { delete navigator.clipboard.writeText; }); }
    const directions = ['Синтетическое исследование: QA', 'Синтетическое исследование: аналитика', 'Синтетическое исследование: UX'];
    for (const [index, direction] of directions.entries()) {
      const number = index + 1;
      await page.locator('#direction' + number).fill(direction);
      await page.locator('#trial' + number).fill('Учебная проба ' + number + ': разобрать небольшой пример');
      await page.locator('#trialResult' + number).fill('Синтетический результат ' + number + ': записаны наблюдения и вопросы');
      await page.locator('#interest' + number).selectOption(String(5 - index));
      await page.locator('#readiness' + number).selectOption('2');
    }
    await page.locator('#researchTime').fill('5 часов в неделю');
    await page.locator('#researchLocation').fill('Синтетический сценарий: удалённо');
    await page.locator('#researchExperience').fill('Учебная практика, без реального отклика работодателю');
    await page.locator('#chosenDirection').selectOption('1');
    await page.locator('#decisionReasons').fill('Предварительная гипотеза: нужны дополнительные источники и проба');
    await page.locator('#next30Days').fill('Неделя 1: выполнить пробу. Неделя 2: разобрать источники. Неделя 3: улучшить работу. Неделя 4: проверить выводы.');
    const checked = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const published = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    async function fillVacancy({ title = 'Синтетическая вакансия: QA-инженер', url = 'https://example.com/synthetic-career-qa?utm_source=acceptance#description', direction = '1', date = checked, publication = published, salary = '100000', currency = 'RUB', period = 'month', tax = 'gross', inference = 'Синтетическая интерпретация: требуется отдельная проба' } = {}) {
      for (const [id, value] of Object.entries({ vacancyTitle: title, vacancyUrl: url, vacancyDate: date, vacancyPublished: publication, vacancySkills: 'Тестирование, SQL', vacancyQuote: 'Синтетический источник для acceptance: нужны тестирование и SQL.', vacancyInference: inference })) await page.locator('#' + id).fill(value);
      await page.locator('#vacancyDirection').selectOption(direction);
      await revealTarget(page, '#vacancySalary');
      await page.locator('#vacancySalary').fill(salary);
      await page.locator('#vacancyCurrency').fill(currency);
      await page.locator('#vacancyPeriod').selectOption(period);
      await page.locator('#vacancyTax').selectOption(tax);
    }
    await fillVacancy();
    await page.locator('#vacancySkills').fill('Тестирование, SQL, SQL');
    await page.locator('#addVacancy').click();
    assert(await records.count() === 1 && (await records.first().innerText()).includes('Синтетическая вакансия: QA-инженер'), 'Manually entered synthetic evidence appears as one source record');
    assert(await records.first().locator('a').getAttribute('href') === 'https://example.com/synthetic-career-qa', 'Stored source removes tracking and fragments without opening the external vacancy');
    assert(await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())) === storageBefore, 'Editing directions and adding evidence does not silently save to the device');
    if (width === 1440) {
      const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      for (const [label, values] of [
        ['non-HTTP URL', { url: 'javascript:alert(1)' }],
        ['duplicate canonical URL', { url: 'https://example.com/synthetic-career-qa?fbclid=acceptance&gclid=duplicate&utm_medium=test#new-fragment' }],
        ['future check date', { url: 'https://example.com/synthetic-future', date: tomorrow, publication: '' }],
        ['publication after checking', { url: 'https://example.com/synthetic-publication', date: published, publication: checked }]
      ]) {
        await fillVacancy(values);
        await page.locator('#addVacancy').click();
        assert(await records.count() === 1 && ((await page.locator('#vacancyError').innerText()).trim().length > 0 || !(await page.locator('#vacancyForm').evaluate(form => form.checkValidity()))), `Invalid evidence is rejected without altering the sample: ${label}`);
      }
      const injection = '<img src=x onerror="document.body.dataset.careerXss=1">';
      await fillVacancy({ title: 'Синтетический XSS ' + injection, url: 'https://example.com/synthetic-career-analyst', direction: '2', salary: '2000', currency: 'EUR', period: 'year', tax: 'net' });
      await page.locator('#addVacancy').click();
      assert(await records.count() === 2 && (await records.nth(1).locator('h4').innerText()).includes(injection) && await records.locator('img').count() === 0 && !(await page.locator('body').getAttribute('data-career-xss')), 'Source text renders literally without executing injected HTML');
      await records.nth(1).locator('[data-edit-vacancy]').click();
      await page.locator('#vacancyTitle').fill('Синтетическая вакансия: аналитик');
      await page.locator('#addVacancy').click();
      assert(await records.count() === 2 && (await records.nth(1).locator('h4').innerText()) === 'Синтетическая вакансия: аналитик', 'Editing a source updates its record instead of adding another vacancy');
      await fillVacancy({ title: 'Синтетическая вакансия: UX', url: 'https://example.com/synthetic-career-ux', direction: '3', salary: '2500', currency: '', period: 'unknown', tax: 'unknown', publication: '' });
      await page.locator('#addVacancy').click();
      await fillVacancy({ title: 'Синтетическая вакансия без зарплаты', url: 'https://example.com/synthetic-career-no-salary', salary: '', currency: '', period: 'unknown', tax: 'unknown', publication: '' });
      await page.locator('#addVacancy').click();
      assert(await records.count() === 4, 'Four distinct synthetic sources remain four records');
      const salaries = await records.locator('p').filter({ hasText: 'Зарплата в источнике:' }).allTextContents();
      assert(salaries[0].includes('100000 · RUB · в месяц · до налогов') && salaries[1].includes('2000 · EUR · в год · после налогов') && salaries[2].includes('2500 · валюта не указана · период не указан · налоги не уточнены') && salaries[3].includes('Не указана'), 'Salary observations retain separate currencies, periods, tax status and missing values');
      assert(!/средн|медиан/i.test(await page.locator('#researchSummary').innerText()) && /У 2 вакансий нет даты публикации/.test(await page.locator('#researchGaps').innerText()), 'Summary does not pool incompatible salaries and counts sources with unknown publication dates');
      await page.locator('#directionFilter').selectOption('2');
      assert(await records.count() === 1 && (await records.first().innerText()).includes('Синтетическая вакансия: аналитик'), 'Direction filtering shows the matching sources without changing their data');
      await page.locator('#directionFilter').selectOption('all');
      await fillVacancy({ title: 'Синтетический пример URL HH', url: 'https://hh.ru/vacancy/123456789?from=vacancy_search_list' });
      await page.locator('#addVacancy').click();
      await fillVacancy({ title: 'Синтетический дубль URL HH', url: 'https://hh.ru/vacancy/123456789?from=employer' });
      await page.locator('#addVacancy').click();
      assert(await records.count() === 5 && /уже есть/.test(await page.locator('#vacancyError').innerText()), 'HH entry-point parameters do not turn one vacancy ID into two sources');
      await page.locator('#cancelEdit').click();
      assert(await page.locator('#vacancyTitle').inputValue() === '', 'Discarding the rejected duplicate clears its draft before saving the accepted sample');
      const hhRecord = records.filter({ has: page.locator('a[href="https://hh.ru/vacancy/123456789"]') });
      assert(await hhRecord.count() === 1, 'HH source is canonicalized by its vacancy ID without requesting the external URL');
      await hhRecord.locator('[data-remove-vacancy]').click();
      assert(await records.count() === 4, 'Removing the temporary duplicate-test record restores the synthetic sample');
    }
    const expectedCount = width === 1440 ? 4 : 1;
    const expectedCounts = width === 1440 ? [2, 1, 1] : [1, 0, 0];
    assert(await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())) === storageBefore, 'Validation and source edits still require explicit saving');
    await noOverflow(page, 'career research populated workspace ' + width);
    await screenshot(page, width, 'career-workspace', '#researchWorkspace');
    await page.locator('#vacancyList').screenshot({ path: `${artifacts}/ai-path-${width}-career-sources.png`, animations: 'disabled' });
    await page.locator('#saveResearch').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-path-career-research-v1')));
    assert(saved.vacancies.length === expectedCount && saved.directions[0].direction === directions[0] && saved.context.chosenDirection === '1', 'Explicit save stores the entered directions, decision and sources on this device');
    await page.locator('#direction1').fill('Несохранённая правка для проверки');
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert(await records.count() === expectedCount && await page.locator('#direction1').inputValue() === directions[0] && await page.locator('#interest1').inputValue() === '5' && await page.locator('#readiness1').inputValue() === '2', 'Reload restores saved evidence and self-assessment rather than an unsaved edit');
    for (const extension of ['json', 'md']) {
      const event = page.waitForEvent('download');
      await page.locator(extension === 'json' ? '#exportResearchJson' : '#exportResearchMarkdown').click();
      const download = await event;
      assert(new RegExp('^ai-path-research-\\d{4}-\\d{2}-\\d{2}\\.' + extension + '$').test(download.suggestedFilename()), 'Research download has its own dated ' + extension + ' filename');
      const path = `${artifacts}/ai-path-${width}-career-research.${extension}`;
      await download.saveAs(path);
      assert(await download.failure() === null, 'Research ' + extension + ' download succeeds');
      const contents = await readFile(path, 'utf8');
      if (extension === 'json') {
        const data = JSON.parse(contents);
        assert(data.version === 1 && data.vacancies.length === expectedCount && data.summary.totalUnique === expectedCount && data.directions.map(direction => direction.direction).join('|') === directions.join('|'), 'JSON exports the actual directions and unique source count');
        assert(data.summary.groups.every((group, index) => group.count === expectedCounts[index]) && data.summary.groups[0].skills.find(([skill]) => skill === 'sql')?.[1] === expectedCounts[0], 'Exported skill frequencies count each requirement once per vacancy within its direction');
        const source = data.vacancies[0];
        assert(source.url === 'https://example.com/synthetic-career-qa' && source.date === checked && source.published === published && source.quote.includes('Синтетический источник') && source.inference.includes('Синтетическая интерпретация'), 'JSON keeps canonical URL, dates, source excerpt and interpretation as separate fields');
        assert(source.salary === '100000' && source.currency === 'RUB' && source.period === 'month' && source.tax === 'gross' && data.context.next30Days.includes('Неделя 4'), 'JSON retains original salary dimensions and the learner’s next-month plan');
      } else {
        assert(contents.startsWith('# Исследование направлений') && directions.every(direction => contents.includes(direction)) && contents.includes('https://example.com/synthetic-career-qa') && contents.includes(checked) && contents.includes('Фрагмент источника:') && contents.includes('Моя интерпретация:') && contents.includes('100000 · RUB · в месяц · до налогов') && contents.includes('Неделя 4'), 'Markdown download is a readable report of the entered evidence, separated interpretation and next steps');
      }
    }
    await page.locator('#clearResearch').click();
    assert(await page.locator('#clearConfirmation').isVisible() && await records.count() === expectedCount, 'Clearing first presents an inline confirmation without deleting evidence');
    await page.locator('#cancelClear').focus();
    await page.keyboard.press('Enter');
    assert(!(await page.locator('#clearConfirmation').isVisible()) && await records.count() === expectedCount && await page.locator('#clearResearch').evaluate(button => document.activeElement === button), 'Cancelling clear preserves records and returns keyboard focus');
    await page.locator('#clearResearch').click();
    await page.locator('#confirmClear').focus();
    await page.keyboard.press('Enter');
    assert(await records.count() === 0 && await page.locator('#direction1').inputValue() === '' && await page.evaluate(() => localStorage.getItem('ai-path-career-research-v1')) === null, 'Confirmed clear removes both the working notebook and its saved copy');
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert(await records.count() === 0 && await page.locator('#chosenDirection').inputValue() === '', 'Cleared research stays blank after reload');
    assert(page.url() === workspaceURL && blocked.length === 0, 'Research actions stay on the page without submitting data or requesting external services: ' + blocked.join(', '));
    const back = page.locator('header').getByRole('link', { name: 'План программы ↗', exact: true });
    const backURL = await schoolLink(page, back, './#selected', context, 'Research return after completing the local workflow');
    await back.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(backURL);
    await selected(page, 'career');
    assert(JSON.stringify(committedContext(page.url())) === JSON.stringify(context), 'Research round trip restores the same program, preparation and pace');
    assert(notebookErrors.length === 0, 'Research workspace has no unhandled browser errors: ' + notebookErrors.join('; '));
  } catch (error) {
    if (notebook && !notebook.isClosed()) await notebook.screenshot({ path: `${artifacts}/ai-path-${width}-career-failure.png`, fullPage: true, animations: 'disabled' }).catch(() => {});
    throw error;
  } finally {
    await browserContext.unroute('**/*', localOnly);
    if (notebook && !notebook.isClosed()) await notebook.close();
  }
  await schoolPage.goto(previous, { waitUntil: 'domcontentloaded' });
  const previousProgram = new URL(previous).searchParams.get('program');
  if (previousProgram) await selected(schoolPage, previousProgram);
}

async function courseEnquiry(page, width) {
  await page.goto(base + '?program=ml&level=project&pace=light#selected', {waitUntil:'domcontentloaded'});
  await page.locator('#catalogFilters [data-filter="neural"]').click();
  await page.locator('#courses [data-start-track="ml"]').click();
  await selected(page, 'ml');
  assert(new URL(page.url()).searchParams.get('level') === 'basic' && await page.locator('#enquiryLevel').inputValue() === 'basic', 'Knowing Python opens the first-model plan with matching preparation');
  await page.locator('#courses [data-start-track="ml-python"]').click();
  await selected(page, 'ml-python');
  assert(new URL(page.url()).searchParams.get('level') === 'zero', 'The from-zero starter explicitly selects beginner preparation');
  await page.locator('#startJump').click();
  assert((await page.locator('#startMeta').innerText()).includes('6 недель') && (await page.locator('#startMeta').innerText()).includes('6 встреч'), 'Request summary includes schedule and meetings beside the chosen course');
  const price = page.locator('.enquiry-price');
  assert((await price.innerText()).includes('Индивидуальный расчёт') && await price.evaluate(el => Boolean(el.compareDocumentPosition(document.querySelector('#contactMentor')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'Pricing conditions appear before the contact action without an invented total');
  const fallback = page.locator('#start details.message-fallback');
  assert(!(await fallback.evaluate(el => el.open)) && await page.locator('#copyMessage').isVisible(), 'Copying a request does not require opening the text disclosure');
  await page.locator('#projectIdea').fill('Учебная таблица для первого проекта');
  await page.locator('#enquiryLevel').focus();
  await page.locator('#enquiryLevel').selectOption('basic');
  await page.locator('#enquiryPace').focus();
  await page.locator('#enquiryPace').selectOption('deep');
  const current = new URL(page.url());
  assert(current.searchParams.get('program') === 'ml-python' && current.searchParams.get('level') === 'basic' && current.searchParams.get('pace') === 'deep' && current.hash === '#start', 'Request controls update the committed route while keeping the request panel as the destination');
  assert((await page.locator('#selTime').innerText()).includes('7+') && await page.locator('#enquiryPace').evaluate(el => document.activeElement === el), 'Changing availability updates the plan and retains native-control focus');
  const message = await page.locator('#contactMessage').inputValue();
  assert(message.includes('есть небольшая база') && message.includes('7+ ч') && message.includes('Учебная таблица для первого проекта') && message.includes(canonicalRoute(page)), 'The request includes actual preparation, pace, idea and the current canonical plan');
  assert(new URL(await page.locator('#contactMentor').getAttribute('href')).searchParams.get('body') === message, 'Email draft agrees with the current on-page request');
  await page.locator('#copyMessage').click();
  await page.waitForFunction(async value => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n') === value, message);
  assert(!(await fallback.evaluate(el => el.open)), 'Successful copy leaves optional preview collapsed');
  const copyFeedback = page.locator('#enquiryCopyStatus');
  assert((await copyFeedback.innerText()).includes('Текст обращения скопирован'), 'Request copy success is reported inline in the request panel');
  assert(await copyFeedback.evaluate(el => el.getAttribute('role') === 'status' && getComputedStyle(el).position !== 'fixed' && !!el.closest('#start')), 'Request feedback is accessible and stays in normal document flow rather than covering mobile fields');
  assert(await page.locator('#toast').count() === 0, 'No fixed notification overlays narrow phone fields');
  await page.locator('#start').screenshot({path:`${artifacts}/ai-path-${width}-course-enquiry-ready.png`,animations:'disabled',style:'.header, .selection-dock, .toast {visibility:hidden!important}'});
  await page.locator('#start').evaluate(el => el.scrollIntoView({block:'start',behavior:'instant'}));
  assert(await page.locator('.school-skip').evaluate(link => !link.matches(':focus') && getComputedStyle(link).opacity === '0'), 'Skip link stays invisible while using the enquiry');
  await page.screenshot({path:`${artifacts}/ai-path-${width}-course-enquiry-ready-viewport.png`,animations:'disabled'});
  await page.locator('#contactMentor').scrollIntoViewIfNeeded();
  await page.screenshot({path:`${artifacts}/ai-path-${width}-course-enquiry-ready-action.png`,animations:'disabled'});
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', {configurable:true, value:async () => {throw new Error('Simulated clipboard denial');}}));
  try {
    await page.locator('#copyMessage').click();
    assert(await fallback.evaluate(el => el.open), 'Clipboard failure opens the real request text for manual copying');
    assert(await page.locator('#contactMessage').evaluate(el => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length), 'Clipboard fallback visibly focuses and selects the complete request');
    assert((await copyFeedback.innerText()).includes('скопируйте его вручную') && await copyFeedback.getAttribute('data-state') === 'error', 'Clipboard denial reports actionable inline feedback, not an overlay');
  } finally {await page.evaluate(() => {delete navigator.clipboard.writeText;});}
  await noOverflow(page, 'course enquiry ' + width);
  await page.locator('#start').screenshot({path:`${artifacts}/ai-path-${width}-course-enquiry.png`,animations:'disabled',style:'.header, .selection-dock, .toast {visibility:hidden!important}'});
  await page.locator('.enquiry-change').click();
  assert(new URL(page.url()).hash === '#programs', 'Changing the course returns to the same-page catalogue');
  await page.locator('#programList [data-program="ml-text"]').click();
  await selected(page, 'ml-text');
  assert(await page.locator('#projectIdea').inputValue() === '' && !(await page.locator('#contactMessage').inputValue()).includes('Учебная таблица'), 'A different course does not inherit another course’s project idea');
  assert(new URL(page.url()).searchParams.get('pace') === 'deep' && await page.locator('#enquiryPace').inputValue() === 'deep', 'An explicit course change carries the chosen availability');
  await page.reload({waitUntil:'domcontentloaded'});
  assert(await page.locator('#enquiryLevel').inputValue() === 'basic' && await page.locator('#enquiryPace').inputValue() === 'deep', 'Reload restores the request parameters from the shared plan URL');
  if (width === 1440) await downloadPlan(page, width, 'enquiry');
}
async function neuralCourses(page, width) {
  const previous = page.url();
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const entrance = page.locator('#courses a[data-neural-courses]');
  const cta = await page.locator('#hero-programs').boundingBox();
  assert(cta && cta.y >= 0 && cta.y + cta.height <= page.viewportSize().height, 'Fresh first viewport contains the complete course action');
  assert((await page.locator('.hero h1').innerText()).includes('Нейросети'), 'Hero names neural networks before the visitor scrolls');
  await page.screenshot({path:`${artifacts}/ai-path-${width}-home-course-hero.png`,animations:'disabled'});
  assert(await entrance.isVisible(), 'Course entrance offers the full syllabus as a secondary link');
  assert((await ids(page.locator('#programList .program:visible'))).join('|') === neuralCourseIds.join('|'), 'All eight neural courses appear in learning order without a search, filter or show-more click');
  assert(await page.locator('#neuralCatalogIntro').isVisible(), 'Initial course group has an explicit neural-network heading');
  await page.locator('#catalogFilters [data-filter="visual"]').click();
  await page.locator('#programSearch').fill('книга');
  await page.locator('#hero-programs').click();
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), neuralCourseIds) && await page.locator('#programSearch').inputValue() === '', 'Hero course action restores the eight neural courses after another filter and search');
  await page.locator('#headerAction').focus();
  await page.keyboard.press('Enter');
  assert(new URL(page.url()).hash === '#courses', 'Fresh desktop and mobile header navigates directly to courses');
  const firstCourse = await page.locator('#programList .program:visible').first().boundingBox();
  const starterPanel = await page.locator('#courses .neural-course-entrance').boundingBox();
  const stickyHeader = await page.locator('.header').boundingBox();
  assert(starterPanel && starterPanel.y >= stickyHeader.y + stickyHeader.height, 'Course action places its starter choices below the sticky header');
  for (const id of ['ml-python', 'ml']) await assertUncovered(page.locator(`#courses [data-start-track="${id}"]`), 'Course entry exposes the complete starter action: ' + id);
  assert(firstCourse && firstCourse.y >= starterPanel.y + starterPanel.height && firstCourse.y - (starterPanel.y + starterPanel.height) <= 32 && firstCourse.y <= page.viewportSize().height, 'The full eight-course catalogue follows the starter choices without a large gap and begins in the same viewport');
  await page.screenshot({path:`${artifacts}/ai-path-${width}-home-course-entry.png`,animations:'disabled'});
  for (const id of ['ml-python', 'ml']) {
    await page.locator(`#courses [data-start-track="${id}"]`).focus();
    await page.keyboard.press('Enter');
    await selected(page, id);
    assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), 'Course starter opens and focuses the corresponding plan: ' + id);
  }
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('#programList .program').first().waitFor({state:'attached'});
  await page.locator('#programList .program:visible img').evaluateAll(images => Promise.all(images.map(async img => {img.loading = 'eager'; await img.decode();})));
  await page.locator('#programs').screenshot({path:`${artifacts}/ai-path-${width}-home-courses.png`,animations:'disabled',style:'.header, .selection-dock {visibility:hidden!important}'});
  await page.locator('#programList [data-program="ml-audio"]').click();
  await selected(page, 'ml-audio');
  assert(new URL(page.url()).searchParams.get('program') === 'ml-audio', 'An initially visible specialization opens its own plan directly from home');
  await page.locator('#catalogFilters [data-filter="neural"]').click();
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), neuralCourseIds), 'Dedicated neural filter exposes all eight courses without expanding the menu');
  await page.locator('#programList .program:visible img').evaluateAll(images => Promise.all(images.map(async img => {img.loading = 'eager'; await img.decode();})));
  await noOverflow(page, 'eight neural course cards ' + width);
  await page.locator('#programs').screenshot({ path: `${artifacts}/ai-path-${width}-neural-course-menu.png`, animations: 'disabled', style: '.header, .selection-dock {visibility:hidden!important}' });
  await page.locator('#catalogFilters [data-filter="all"]').click();
  await page.locator('#programSearch').fill('нейронки');
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), neuralCourseIds), 'Every neural course can be found with the colloquial search term');
  await chooseQuiz(page, {goal:'neural', interest:'ml-text', level:'zero', pace:'light'});
  await selected(page, 'ml-python');
  assert((await ids(page.locator('#recommendationList .program'))).includes('ml-text'), 'Beginner preparation preserves the requested text course as an alternative');
  await chooseQuiz(page, {goal:'neural', interest:'ml-audio', level:'basic', pace:'deep'});
  await selected(page, 'ml-audio');
  // Clear the catalogue query through its real control to reveal the group-specific guide link.
  await page.locator('#clearProgramSearch').click();
  assert(await entrance.isVisible(), 'Clearing the neural search restores its starter and full-guide entrance');
  // Carry the current level and pace into the course guide and each explicit target.
  await entrance.click();
  await page.waitForURL('**/neural-courses.html?*');
  assert(await page.locator('[data-neural-course]').count() === 8, 'Guide has eight standalone course cards');
  const manifest = JSON.parse(await readFile('dist/ai-path/data/neural-notebooks.json', 'utf8'));
  const expectedCounts = {'ml-python':21, ml:4, 'ml-data':3, 'ml-vision':18, 'ml-text':10, 'ml-audio':2, 'ml-series':5, 'ml-tuning':3};
  const links = await page.locator('[data-course-notebook]').evaluateAll(elements => elements.map(el => ({url:el.href, course:el.dataset.courseNotebook, status:el.dataset.notebookStatus})));
  assert(links.length === 66 && new Set(links.map(link => link.url)).size === 66, 'All 66 original notebooks have exactly one course assignment');
  for (const n of manifest.notebooks) {
    const target = `https://github.com/${manifest.repository}/blob/${manifest.ref}/${n.path.split('/').map(encodeURIComponent).join('/')}`;
    assert(links.some(link => link.url === target && link.course === n.course && link.status === n.status), 'Course link preserves source path and readiness: ' + n.path);
  }
  assert(links.filter(link => link.status === 'starter').length === 1 && links.filter(link => link.status === 'lesson').length === 65, 'One starter and 65 short CPU lessons are distinguished');
  assert(await page.locator('[data-notebook-archive]').count() === 66, 'Every short lesson retains an original experiment link');
  for (const id of neuralCourseIds) {
    const card = page.locator(`[data-neural-course="${id}"]`);
    assert(await card.locator('[data-course-notebook]').count() === expectedCounts[id], 'Notebook coverage matches the source inventory: ' + id);
    await card.scrollIntoViewIfNeeded();
    await card.locator('img').evaluate(async img => { img.loading = 'eager'; await img.decode(); });
    const planLink = card.locator('[data-course-plan]');
    const url = new URL(await planLink.getAttribute('href'), page.url());
    assert(url.searchParams.get('program') === id && url.searchParams.get('level') === 'basic' && url.searchParams.get('pace') === 'deep', 'Course action changes only the target while retaining preparation and pace: ' + id);
  }
  const practice = page.locator('#kaggle-practice');
  const practicePaths = await practice.locator('article[data-practice-path]').evaluateAll(cards => cards.map(card => card.dataset.practicePath));
  assert(sameMembers(practicePaths, ['train', 'finetune', 'kaggle']), 'Kaggle practice distinguishes training, fine-tuning and competition preparation without adding a ninth course');
  const practicePlans = await practice.locator('a[data-practice-plan]').evaluateAll(anchors => anchors.map(link => ({program:link.dataset.practicePlan, href:link.href})));
  assert(sameMembers(practicePlans.map(link => link.program), ['ml', 'ml-vision', 'ml-data']), 'Each practice path points to its existing course');
  for (const link of practicePlans) {
    const target = new URL(link.href);
    const school = new URL(base);
    assert(target.origin === school.origin && target.pathname === school.pathname && target.hash === '#selected' && target.searchParams.get('program') === link.program, 'Practice plan opens the intended school program: ' + link.program);
    assert(target.searchParams.get('level') === 'basic' && target.searchParams.get('pace') === 'deep', 'Practice plan retains the incoming preparation and pace: ' + link.program);
  }
  const examples = await practice.locator('[data-kaggle-example]').evaluateAll(anchors => anchors.map(link => link.href));
  assert(sameMembers(examples, [
    'https://www.kaggle.com/competitions/digit-recognizer',
    'https://www.kaggle.com/competitions/house-prices-advanced-regression-techniques'
  ]), 'Beginner competition examples link to their official Kaggle pages');
  const kaggleSteps = practice.locator('details#kaggle-steps');
  const kaggleSummary = kaggleSteps.locator(':scope > summary');
  assert(!(await kaggleSteps.evaluate(el => el.open)), 'The optional competition steps start collapsed');
  await kaggleSummary.focus();
  await page.keyboard.press('Enter');
  assert(await kaggleSteps.evaluate(el => el.open) && await kaggleSteps.locator('ol > li:visible').count() === 4, 'Keyboard activation reveals all four steps to a first submission');
  await noOverflow(page, 'Kaggle practice ' + width);
  await practice.screenshot({path:`${artifacts}/ai-path-${width}-kaggle-practice.png`,animations:'disabled'});
  await kaggleSummary.focus();
  await page.keyboard.press('Space');
  assert(!(await kaggleSteps.evaluate(el => el.open)), 'The competition steps also close by keyboard');
  await page.screenshot({path:`${artifacts}/ai-path-${width}-neural-course-guide.png`,fullPage:true,animations:'disabled'});
  const details = page.locator('#ml-vision details');
  await details.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert(await details.getAttribute('open') !== null && await details.locator('[data-course-notebook]').first().isVisible(), 'Course syllabus and source materials open by keyboard');
  await noOverflow(page, 'expanded neural course guide ' + width);
  await page.locator('#ml-vision').screenshot({path:`${artifacts}/ai-path-${width}-neural-course-syllabus.png`,animations:'disabled'});
  if (width === 390) {
    await page.emulateMedia({colorScheme:'dark'});
    await page.locator('#ml-text').screenshot({path:`${artifacts}/ai-path-${width}-neural-course-dark.png`,animations:'disabled'});
    await page.emulateMedia({colorScheme:'light'});
  }
  const guideURL = page.url();
  await practice.locator('[data-practice-plan="ml-data"]').focus();
  await page.keyboard.press('Enter');
  await selected(page, 'ml-data');
  assert(new URL(page.url()).searchParams.get('level') === 'basic' && new URL(page.url()).searchParams.get('pace') === 'deep', 'Keyboard practice action opens the tabular ML plan with the selected preparation and pace');
  await page.goBack({waitUntil:'domcontentloaded'});
  assert(page.url() === guideURL, 'Returning from the practice plan restores the course guide URL');
  await page.locator('[data-course-plan="ml-series"]').click();
  await selected(page, 'ml-series');
  assert(new URL(page.url()).searchParams.get('pace') === 'deep' && (await page.locator('#selSteps').textContent()).includes('хронологическое'), 'Course plan opens its own curriculum and preserves the pace');
  if (width === 1440) await downloadPlan(page, width, 'neural-course');
  await page.goto(base + 'neural-networks.html?task=text', {waitUntil:'domcontentloaded'});
  assert(await page.locator('#nn-selected-project').getAttribute('data-selected-project') === 'text', 'Course architecture shortcut opens the requested text model');
  assert(new URL(await page.locator('[data-nn-start]').getAttribute('href'),page.url()).searchParams.get('program') === 'ml-text', 'Text architecture offers its own text course, not a generic plan');
  const kaggleGuide = page.locator('[data-kaggle-guide]');
  assert(await kaggleGuide.count() === 1, 'Architecture guide offers one direct entrance to training and Kaggle practice');
  await schoolLink(page, kaggleGuide, 'neural-courses.html#kaggle-practice', null, 'Kaggle practice guide');
  await page.goto(base + 'neural-networks.html?task=unknown', {waitUntil:'domcontentloaded'});
  assert(await page.locator('#nn-selected-project').getAttribute('data-selected-project') === 'start', 'Unknown architecture task falls back to the starter');
  if (width === 1440) {
    const plainContext = await page.context().browser().newContext({javaScriptEnabled:false});
    try {
      const plain = await plainContext.newPage();
      await plain.goto(base + 'neural-courses.html');
      assert(await plain.locator('[data-neural-course]').count() === 8 && await plain.locator('[data-course-notebook]').count() === 66, 'Course curricula and full source index are available without JavaScript');
      assert(await plain.locator('#kaggle-practice article[data-practice-path]').count() === 3 && await plain.locator('#kaggle-steps ol > li').count() === 4, 'Training paths and competition steps are available without JavaScript');
    } finally { await plainContext.close(); }
  }
  await page.goto(previous, {waitUntil:'domcontentloaded'});
}

async function neuralNetworks(page, width) {
  const previous = page.url();
  const notebookSource = JSON.parse(await readFile('dist/ai-path/data/neural-notebooks.json', 'utf8'));
  const sourceRoot = `https://github.com/${notebookSource.repository}/blob/${notebookSource.ref}/`;
  const projects = [
    ['start', 3, /MLP.*NumPy/], ['photo', 4, /CNN.*Conv2D/], ['text', 4, /Embedding.*LSTM/],
    ['objects', 4, /SSDLite.*MobileNetV2/], ['audio', 4, /признаки.*Dense/], ['tuning', 4, /MLP.*Keras Tuner/]
  ];
  await page.goto(base + '#research', { waitUntil: 'domcontentloaded' });
  const entrance = page.locator('#research a[data-neural-entry]');
  assert(await entrance.count() === 1 && await entrance.getAttribute('href') === 'neural-networks.html', 'Research section offers one direct entrance to the visual neural-network guide');
  const entryBounds = await entrance.boundingBox();
  assert(entryBounds && entryBounds.height >= 44, 'Neural-network entrance has a usable touch target');
  await entrance.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(new URL('neural-networks.html', base).href);
  await page.locator('#nn-choice-grid [data-nn-project]').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const board = page.locator('#nn-readable-board');
  const details = page.locator('#nn-selected-project');
  const scene = page.locator('#nn-arch-scene');
  assert(await board.isVisible() && await page.locator('main').count() === 1 && await page.locator('h1').count() === 1, 'Visual guide loads as a standalone customer page');
  assert(await page.locator('[role="tab"], .nn-backlog').count() === 0, 'Public guide contains no internal preparation board');
  const cards = page.locator('#nn-choice-grid [data-nn-project]');
  assert(sameMembers(await cards.evaluateAll(elements => elements.map(el => el.dataset.nnProject)), projects.map(([id]) => id)), 'Guide exposes the six distinct project choices');
  const initialCards = await page.evaluate(html => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('#nn-choice-grid [data-nn-project]')]
    .map(card => ({id:card.dataset.nnProject, text:card.textContent.replace(/\s+/g, ' ').trim(), disabled:card.disabled})), await readFile('dist/ai-path/neural-networks.html', 'utf8'));
  const hydratedCards = await cards.evaluateAll(elements => elements.map(card => ({id:card.dataset.nnProject, text:card.textContent.replace(/\s+/g, ' ').trim(), disabled:card.disabled})));
  assert(sameMembers(initialCards.map(card => card.id), projects.map(([id]) => id)) && initialCards.every(card => card.disabled), 'All six readable model cards are in initial HTML before the controller enables them');
  assert(initialCards.every(initial => hydratedCards.some(card => card.id === initial.id && card.text === initial.text && !card.disabled)), 'Hydration enables the existing cards without changing their text or inserting a late grid');
  assert(await details.getAttribute('data-selected-project') === 'start', 'Guide initially explains the beginner model');
  for (const card of await cards.all()) {
    assert(await card.evaluate(el => el.tagName === 'BUTTON' && el.type === 'button' && el.querySelectorAll('button, a, input, select, textarea').length === 0), 'Each model card is one native keyboard action');
    assert(await card.locator('.nn-mini-arch[aria-hidden="true"] svg').count() === 1, 'Every model card has a schematic thumbnail alongside its text label');
  }
  await noOverflow(page, 'neural guide cards ' + width);
  await page.locator('#nn-choice-grid').screenshot({ path: `${artifacts}/ai-path-${width}-neural-cards.png`, animations: 'disabled' });
  const sources = new Set();
  let stageChecks = 0;
  for (const [id, stageCount, modelPattern] of projects) {
    const card = page.locator(`#nn-choice-grid [data-nn-project="${id}"]`);
    await card.focus();
    await page.keyboard.press('Enter');
    assert(await details.getAttribute('data-selected-project') === id, `Keyboard selection opens the intended neural project: ${id}`);
    assert((await page.locator('#nn-choice-grid [aria-pressed="true"]').evaluateAll(elements => elements.map(el => el.dataset.nnProject))).join('|') === id, `Exactly one model card is selected: ${id}`);
    assert(modelPattern.test(await page.locator('#nn-model-title').innerText()), `Selected project names its actual model family: ${id}`);
    assert(await page.locator('#nn-steps li').count() === 4 && await page.locator('#nn-artifacts li').count() === 3, `Selected project explains four teaching steps and three concrete artifacts: ${id}`);
    for (const selector of ['#nn-input-detail', '#nn-model-detail', '#nn-output-detail', '#nn-limit', '#nn-readiness']) {
      assert((await page.locator(selector).innerText()).trim().length > 25, `Project gives a useful explanation of ${selector}: ${id}`);
    }
    const readiness = await page.locator('#nn-readiness').innerText();
    assert(/Короткий урок · CPU · 3 шага/.test(readiness), `Readiness names the short CPU lesson separately from the model diagram: ${id}`);
    assert((await page.locator('#nn-lesson-title').innerText()).trim().length > 5, `The short lesson has its own readable title: ${id}`);
    const source = page.locator('#nn-source-link');
    const href = await source.getAttribute('href');
    assert(href.startsWith(sourceRoot) && href.endsWith('.ipynb'), `Project source is a pinned notebook rather than a mutable branch: ${id}`);
    assert(await source.getAttribute('target') === '_blank' && /noopener/.test(await source.getAttribute('rel')), `Notebook source opens safely without replacing the lesson: ${id}`);
    const matchingLesson = notebookSource.notebooks.find(n => href === sourceRoot + n.path.split('/').map(encodeURIComponent).join('/'));
    assert(matchingLesson && (await page.locator('#nn-lesson-title').innerText()) === matchingLesson.title, `Guide uses the same lesson title as the catalog: ${id}`);
    const archived = await page.locator('#nn-archive-link').getAttribute('href');
    assert(archived === `https://github.com/${notebookSource.repository}/blob/${notebookSource.archiveRef}/` + matchingLesson.path.split('/').map(encodeURIComponent).join('/'), `Advanced original remains pinned separately: ${id}`);
    sources.add(href);
    assert((await page.locator('#nn-arch-note').innerText()).includes('не запуск нейросети'), `Diagram is explicitly an explanation rather than simulated model execution: ${id}`);
    const controls = page.locator('#nn-arch-controls [data-arch-step]');
    assert(await controls.count() === stageCount && await scene.locator('svg[role="img"] > g[data-arch-stage]').count() === stageCount, `Architecture and controls contain the expected processing stages: ${id}`);
    assert((await scene.locator('svg > title').textContent()).includes(await page.locator('#nn-model-title').innerText()), `Architecture has an accessible model-specific description: ${id}`);
    assert(await controls.first().getAttribute('aria-pressed') === 'true', `Switching project resets its explanation to the first stage: ${id}`);
    const captions = new Set();
    for (let stage = 0; stage < stageCount; stage += 1) {
      const control = controls.nth(stage);
      const bounds = await control.boundingBox();
      assert(bounds && bounds.height >= 44, `Architecture control remains touchable: ${id}/${stage}`);
      await control.focus();
      await page.keyboard.press(stage % 2 ? 'Space' : 'Enter');
      assert(await control.evaluate(el => document.activeElement === el), `Stage explanation preserves keyboard focus: ${id}/${stage}`);
      const active = await page.locator('#nn-arch-controls [aria-pressed="true"]').evaluateAll(elements => elements.map(el => el.dataset.archStep));
      assert(active.join('|') === String(stage), `Exactly the activated architecture stage is selected: ${id}/${stage}`);
      const caption = (await page.locator('#nn-arch-caption').innerText()).trim();
      assert(caption.startsWith(`${stage + 1}. `) && caption.length > 45, `Activated stage explains its operation in words: ${id}/${stage}`);
      captions.add(caption);
      stageChecks += 1;
    }
    assert(captions.size === stageCount, `Every architecture stage has its own explanation: ${id}`);
    const geometry = await scene.locator('svg').evaluate(svg => ({
      width: svg.viewBox.baseVal.width, height: svg.viewBox.baseVal.height,
      nodes: [...svg.querySelectorAll(':scope > g[data-arch-stage]')].map(stage => {
        const box = stage.firstElementChild.getBBox();
        const labels = [...stage.querySelectorAll('text')].map(text => {
          const bounds = text.getBBox();
          return { text: text.textContent, left: bounds.x, right: bounds.x + bounds.width, font: parseFloat(getComputedStyle(text).fontSize) };
        });
        return { x: box.x, y: box.y, right: box.x + box.width, bottom: box.y + box.height, labels };
      })
    }));
    const vertical = width < 630;
    assert(geometry.nodes.every((node, index, nodes) => index === 0 || (vertical
      ? Math.abs(node.x - nodes[0].x) < 1 && node.y > nodes[index - 1].bottom
      : Math.abs(node.y - nodes[0].y) < 1 && node.x > nodes[index - 1].right)), `Architecture flows ${vertical ? 'vertically on a phone' : 'horizontally on desktop'}: ${id}`);
    assert(geometry.nodes.every(node => node.x >= 0 && node.right <= geometry.width + 1 && node.y >= 0 && node.bottom <= geometry.height + 1 &&
      node.labels.every(label => label.font >= 11 && label.left >= node.x - 1 && label.right <= node.right + 1)), `Architecture labels remain readable inside their stages: ${id} at ${width}px`);
    await noOverflow(page, `neural ${id} ${width}`);
    await details.screenshot({ path: `${artifacts}/ai-path-${width}-neural-${id}.png`, animations: 'disabled' });
  }
  assert(stageChecks === 23 && sources.size === 6, 'All 23 architecture stages work and all six source notebooks are distinct');
  if (width === 390) {
    await page.emulateMedia({ colorScheme: 'dark' });
    await details.screenshot({ path: `${artifacts}/ai-path-${width}-neural-dark.png`, animations: 'disabled' });
    await page.emulateMedia({ colorScheme: 'light' });
  }
  const backLinks = page.locator('a[data-nn-back]');
  assert(await backLinks.count() >= 1, 'Neural guide offers a return to the school archive');
  for (const back of await backLinks.all()) assert(new URL(await back.getAttribute('href'), page.url()).href === base + '#research', 'Return link preserves the school research section');
  await backLinks.first().focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(base + '#research');
  assert(await page.locator('#research a[data-neural-entry]').isVisible(), 'Keyboard return restores the real school research section');
  await page.goto(base + 'neural-networks.html', { waitUntil: 'domcontentloaded' });
  const start = page.locator('a[data-nn-start]');
  const startURL = new URL(await start.getAttribute('href'), page.url());
  assert(startURL.pathname === new URL(base).pathname && startURL.searchParams.get('program') === 'ml' && startURL.searchParams.get('level') === 'zero', 'Neural guide links to the existing ML program with beginner preparation');
  await start.focus();
  await page.keyboard.press('Enter');
  await selected(page, 'ml');
  assert((await page.locator('#selRequirement').innerText()).includes('Python'), 'ML program keeps its Python prerequisite after entering from the visual guide');
  await page.goto(previous, { waitUntil: 'domcontentloaded' });
  const program = new URL(previous).searchParams.get('program');
  if (program) await selected(page, program);
}

async function schoolNavigation(page) {
  const build = { program: 'build', level: 'basic', pace: 'light' };
  await page.goto(base + '?program=build&level=basic&pace=light#selected', { waitUntil: 'domcontentloaded' });
  await selected(page, 'build');
  await revealTarget(page, '#selRefs');
  const previewLink = page.locator('#selRefs').getByRole('link', { name: 'Pocitel: учебный лендинг ↗', exact: true });
  const previewURL = await schoolLink(page, previewLink, 'examples/pocitel.html', build, 'Selected plan café preview');
  const popupEvent = page.waitForEvent('popup');
  await previewLink.click();
  const preview = await popupEvent;
  const popupErrors = [];
  preview.on('pageerror', error => popupErrors.push(error.message));
  try {
    await preview.waitForLoadState('domcontentloaded');
    await preview.waitForURL(previewURL);
    const portfolioURL = await schoolLink(preview, preview.locator('[data-demo-back]'), 'studio.html', build, 'Café preview return');
    await preview.locator('[data-demo-back]').click();
    await preview.waitForURL(portfolioURL);
    const planURL = await schoolLink(preview, preview.locator('#studio-build'), '#selected', build, 'Portfolio return to development plan');
    await preview.locator('#studio-build').click();
    await preview.waitForURL(planURL);
    await selected(preview, 'build');
    const message = await preview.locator('#contactMessage').inputValue();
    assert(message.includes(canonicalRoute(preview)) && message.includes('есть небольшая база') && message.includes('2–3 ч'), 'Plan→preview→portfolio→plan keeps preparation, pace and the matching contact draft');
    assert(popupErrors.length === 0, 'Preview round trip has no unhandled browser errors');
  } finally {
    await preview.close();
  }

  const design = { program: 'designlab', level: 'project', pace: 'deep' };
  await page.goto(base + '?program=designlab&level=project&pace=deep#selected', { waitUntil: 'domcontentloaded' });
  await selected(page, 'designlab');
  const portfolio = page.locator('#web-studio').getByRole('link', { name: 'Открыть портфолио ↗', exact: true });
  const portfolioURL = await schoolLink(page, portfolio, 'studio.html', design, 'Design Lab portfolio');
  await portfolio.click();
  await page.waitForURL(portfolioURL);
  const demo = page.locator('[data-studio-project="flora"] [data-studio-demo]');
  const demoURL = await schoolLink(page, demo, 'examples/flora.html', design, 'Design Lab visual example');
  await demo.click();
  await page.waitForURL(demoURL);
  const plan = page.locator('[data-demo-program]');
  const planURL = await schoolLink(page, plan, '#selected', design, 'Visual example return to Design Lab');
  await plan.click();
  await page.waitForURL(planURL);
  await selected(page, 'designlab');
  assert(await page.locator('#levels [data-level="project"]').getAttribute('aria-pressed') === 'true' && await page.locator('#paces [data-pace="deep"]').getAttribute('aria-pressed') === 'true', 'Design Lab→portfolio→example→plan retains the existing project and chosen pace');
  assert((await page.locator('#contactMessage').inputValue()).includes(canonicalRoute(page)), 'Returned Design Lab contact draft uses the restored route');
  await revealTarget(page, '#website-programs');
  const switchProgram = page.locator('#website-programs').getByRole('link', { name: 'AI Разработчик', exact: true });
  const switchURL = await schoolLink(page, switchProgram, '#selected', { ...design, program: 'build' }, 'Website comparison alternative');
  await switchProgram.click();
  await page.waitForURL(switchURL);
  await selected(page, 'build');
  assert(await page.locator('#levels [data-level="project"]').getAttribute('aria-pressed') === 'true' && await page.locator('#paces [data-pace="deep"]').getAttribute('aria-pressed') === 'true', 'Static website comparison changes the program while preserving the chosen preparation and pace');
}
async function historySelection(page) {
  const buildRoute = base + '?program=build&level=basic&pace=light#selected';
  await page.goto(buildRoute, { waitUntil: 'domcontentloaded' });
  await selected(page, 'build');
  const buildTitle = (await page.locator('#selTitle').innerText()).trim();
  await page.locator('#hero-programs').click();
  await page.waitForURL(base + '?program=build&level=basic&pace=light#courses');
  await page.locator('#showAllPrograms').click();
  await page.locator('#programList [data-program="designlab"]').click();
  await selected(page, 'designlab');
  const designRoute = page.url();
  const designTitle = (await page.locator('#selTitle').innerText()).trim();
  const historyLength = await page.evaluate(() => history.length);

  async function restored(id, title, route) {
    await page.waitForURL(route);
    await selected(page, id);
    assert((await page.locator('#selTitle').innerText()).trim() === title, `Browser history restores the visible ${id} plan rather than only its URL`);
    assert((await ids(page.locator('#programList .program[aria-pressed="true"]'))).join('|') === id, `Browser history restores the selected menu card: ${id}`);
    const message = await page.locator('#contactMessage').inputValue();
    const email = new URL(await page.locator('#contactMentor').getAttribute('href'));
    assert(message.includes(title) && message.includes(canonicalRoute(page)) && email.searchParams.get('body') === message, `Restored ${id} plan and contact draft agree with the URL`);
    assert(await page.locator('#levels [data-level="basic"]').getAttribute('aria-pressed') === 'true' && await page.locator('#paces [data-pace="light"]').getAttribute('aria-pressed') === 'true', `History restores the committed preparation and pace: ${id}`);
    assert(await page.evaluate(() => history.length) === historyLength, 'Restoring a browser entry does not write another history entry');
  }

  await page.goBack({ waitUntil: 'domcontentloaded' });
  await restored('build', buildTitle, buildRoute);
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await restored('designlab', designTitle, designRoute);

  // Changing only the fragment must leave unsubmitted answers separate from the plan.
  await page.locator('#levels [data-level="project"]').click();
  await page.locator('#paces [data-pace="deep"]').click();
  const committedMessage = await page.locator('#contactMessage').inputValue();
  await page.locator('#hero-programs').click();
  const menuRoute = page.url();
  await page.locator('.catalog-more a[href="#selector"]').click();
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForURL(menuRoute);
  assert(await page.locator('#levels [data-level="project"]').getAttribute('aria-pressed') === 'true' && await page.locator('#paces [data-pace="deep"]').getAttribute('aria-pressed') === 'true', 'Fragment-only Back preserves unsubmitted quiz answers');
  assert(await page.locator('#contactMessage').inputValue() === committedMessage && new URL(page.url()).searchParams.get('pace') === 'light', 'Fragment-only Back preserves the committed plan separately from draft answers');

  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('#hero-programs').click();
  await page.locator('#showAllPrograms').click();
  await page.locator('#programList [data-program="build"]').click();
  await selected(page, 'build');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForURL(base);
  assert(await page.locator('#selected').isHidden() && await page.locator('#results').isHidden(), 'Back to a fresh entry clears the committed plan and stale recommendations');
  assert(await page.locator('#programList .program[aria-pressed="true"]').count() === 0 && await page.locator('#selectionDock').isHidden(), 'Fresh history entry clears selected menu and dock state');
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await selected(page, 'build');
}
async function desktopRegressions(page) {
  // Experience describes the current topic; unfinished changes must not rewrite a committed plan.
  await chooseQuiz(page, { goal: 'visual', interest: 'books', level: 'project', pace: 'balanced' });
  await selected(page, 'books');
  const bookURL = page.url();
  const bookTitle = await page.locator('#selTitle').innerText();
  const bookMessage = await page.locator('#contactMessage').inputValue();
  await page.locator('#goals [data-goal="research"]').click();
  assert(await page.locator('#interests [data-interest="ml"]').getAttribute('aria-pressed') === 'true', 'Switching to research starts with its ML topic');
  assert(await page.locator('#levels [data-level="zero"]').getAttribute('aria-pressed') === 'true', 'A new goal resets draft experience instead of reusing book-project experience');
  assert(/Python/.test(await page.locator('#levelHint').innerText()), 'ML experience guidance names its relevant Python preparation');
  assert(page.url() === bookURL && await page.locator('#selTitle').innerText() === bookTitle && await page.locator('#contactMessage').inputValue() === bookMessage, 'Changing the draft goal preserves the committed book title, project-level URL and contact draft');
  assert(new URL(page.url()).searchParams.get('program') === 'books' && new URL(page.url()).searchParams.get('level') === 'project', 'Book selection retains its explicit project experience until the new answers are submitted');
  await page.locator('#showRecommendation').click();
  await selected(page, 'ml-python');
  assert(new URL(page.url()).searchParams.get('level') === 'zero', 'Submitting the new ML goal uses its reset beginner experience and recommends preparation');
  const preparationURL = page.url();
  const preparationTitle = await page.locator('#selTitle').innerText();
  await page.locator('#levels [data-level="project"]').click();
  await page.locator('#interests [data-interest="frontier"]').click();
  assert(await page.locator('#levels [data-level="zero"]').getAttribute('aria-pressed') === 'true', 'Changing interest within the research goal also resets topic-specific experience');
  assert(page.url() === preparationURL && await page.locator('#selTitle').innerText() === preparationTitle, 'Unsubmitted interest changes preserve the committed preparation plan');

  await chooseQuiz(page, { goal: 'research', interest: 'ml', level: 'zero' });
  await selected(page, 'ml-python');
  assert((await ids(page.locator('#recommendationList .program'))).includes('ml'), 'Beginner keeps the desired ML destination among alternatives');
  assert((await page.locator('#resultReason').innerText()).trim().length > 25, 'Beginner recommendation explains the preparation route');
  await page.locator('#recommendationList [data-program="ml"]').click();
  await selected(page, 'ml');
  assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), 'Explicit candidate choice receives accessible focus');
  assert((await page.locator('#selRequirement').innerText()).includes('Python'), 'Manual advanced choice still shows its prerequisite');
  assert(await page.locator('#results').isVisible(), 'Opening a recommended alternative preserves the other candidates');
  await page.locator('#backToResults').click();
  await comparison(page);


  await chooseQuiz(page, { goal: 'research', interest: 'frontier', level: 'project', pace: 'deep' });
  await selected(page, 'frontier');
  assert(new URL(page.url()).searchParams.get('level') === 'project', 'Existing project level remains explicit');
  const frozenURL = page.url();
  const frozenPace = await page.locator('#selTime').innerText();
  await page.locator('#paces [data-pace="light"]').click();
  assert(!(await page.locator('#results').isVisible()), 'Editing answers invalidates the old recommendation');
  assert((await page.locator('#recommendation').innerText()).includes('Ответы изменены'), 'Visitor is told to update the recommendation');
  assert(page.url() === frozenURL && await page.locator('#selTime').innerText() === frozenPace, 'Previously selected route is not silently rewritten by unfinished answers');
  await page.locator('#showRecommendation').click();
  assert(new URL(page.url()).searchParams.get('pace') === 'light', 'Submitting changed answers updates the chosen pace');
  assert((await page.locator('#selPaceNote').innerText()).trim().length > 20, 'Light pace has a concrete explanation');

  await revealTarget(page, '#programList');
  for (const [filter, expected] of Object.entries(groups)) {
    await page.locator(`#catalogFilters [data-filter="${filter}"]`).click();
    assert(sameMembers(await ids(page.locator('#programList .program:visible')), expected), `Catalog ${filter} filter contains the correct programs`);
  }
  await page.locator('#catalogFilters [data-filter="all"]').click();
  if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
  assert(sameMembers(await ids(page.locator('#programList .program:visible')), programIds), 'All programs remain reachable in the catalog');
  await page.locator('#programList [data-program="comics"]').click();
  await selected(page, 'comics');
  assert((await page.locator('#selOutcome').innerText()).includes('PDF'), 'Comic program preserves its concrete PDF deliverable');

  for (const button of await page.locator('[data-start-track]').all()) {
    if (await button.evaluate(el => Boolean(el.closest('.neural-course-entrance'))) && !(await button.isVisible())) {
      if (await page.locator('#clearProgramSearch').isVisible()) await page.locator('#clearProgramSearch').click();
      await page.locator('#catalogFilters [data-filter="neural"]').click();
      assert(await button.isVisible(), 'Selecting the neural category reveals its contextual starter action');
    }
    await revealTarget(page, button);
    const id = await button.getAttribute('data-start-track');
    await button.click();
    await selected(page, id);
  }
  await revealTarget(page, '#chooseAwakening');
  assert(await page.locator('#chooseAwakening').evaluate(el => el.closest('#examples') !== null), 'Awakening action is kept with its single detailed project case');
  assert(await page.locator('#awakening > .project-shot').count() === 1 && await page.locator('#awakening .awakening-shots .project-shot').count() === 2 && await page.locator('.awakening-grid').count() === 0, 'Awakening keeps three current views in one detailed project case');
  await page.locator('#chooseAwakening').click();
  await selected(page, 'game');
  assert((await page.locator('#selTitle').innerText()).includes('Пробуждение'), 'Awakening CTA preserves the game route');

  for (const id of programIds) {
    await page.goto(`${base}?program=${id}&level=project&pace=light#selected`, { waitUntil: 'domcontentloaded' });
    await selected(page, id);
    assert(await page.locator('#levels [data-level="project"]').getAttribute('aria-pressed') === 'true', `Deep link restores project experience for ${id}`);
    assert(await page.locator('#paces [data-pace="light"]').getAttribute('aria-pressed') === 'true', `Deep link restores light pace for ${id}`);
    assert(sameMembers(await ids(page.locator('#programList .program')), programIds), `Deep link preserves access to all programs: ${id}`);
  }
  await page.goto(`${base}?program=furniture&level=constructor&pace=__proto__#selected`, { waitUntil: 'domcontentloaded' });
  await selected(page, 'furniture');
  assert(await page.locator('#levels [data-level="zero"]').getAttribute('aria-pressed') === 'true', 'Invalid level uses the supported default');
  assert(await page.locator('#paces [data-pace="balanced"]').getAttribute('aria-pressed') === 'true', 'Invalid pace uses the supported default');
  await page.goto(`${base}?program=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&level=__proto__&pace=constructor#selected`, { waitUntil: 'domcontentloaded' });
  assert(!(await page.locator('#selected').isVisible()) && !(await page.locator('#results').isVisible()), 'Unknown route values do not fabricate a selected program');
  assert(await page.locator('#levels [data-level="zero"]').getAttribute('aria-pressed') === 'true', 'Malformed URL retains safe level');
  assert(await page.locator('#paces [data-pace="balanced"]').getAttribute('aria-pressed') === 'true', 'Malformed URL retains safe pace');
}

async function publishedVideoProjects(page, width) {
  await page.goto(base + '#ai-video-projects', { waitUntil: 'domcontentloaded' });
  const section = page.locator('#ai-video-projects');
  assert(await section.isVisible(), 'The direct video fragment opens the containing gallery');
  assert(await section.locator('.video-project').count() === 3, 'Music, motion comic and kids song examples are present');
  assert(await section.locator('iframe').count() === 0, 'Video examples do not preload third-party players');
  const sources = ['qphyGphln8Y', 'r8bzKUnLKKE', 'eCpVmBcfARI'];
  for (let i = 0; i < sources.length; i += 1) {
    assert(await section.locator('.video-project-links a').nth(i * 2).getAttribute('href') === `https://www.youtube.com/watch?v=${sources[i]}`, 'Each fallback opens its corresponding published video');
    const playerBox = await section.locator('[data-video-player]').nth(i).boundingBox();
    const buttonBox = await section.locator('[data-video-play]').nth(i).boundingBox();
    assert(buttonBox && playerBox && buttonBox.y >= playerBox.y && buttonBox.y + buttonBox.height <= playerBox.y + playerBox.height + 1, `The complete play button fits inside the cover at ${width}px`);
  }
  await noOverflow(page, 'published video projects');
  await section.screenshot({ path: `${artifacts}/ai-path-${width}-video-projects.png`, animations: 'disabled', style: '.header,.selection-dock {visibility:hidden!important}' });

  // Exercise our controls with an isolated fixture, never a customer or YouTube action in CI.
  const pattern = 'https://www.youtube-nocookie.com/**';
  const fixture = route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html lang="en"><head><title>Video fixture</title></head><body>Embedded video fixture</body></html>' });
  await page.context().route(pattern, fixture);
  try {
    for (let i = 0; i < sources.length; i += 1) {
      const play = section.locator('[data-video-play]').nth(i);
      await play.focus();
      await page.keyboard.press('Enter');
      assert(await section.locator('iframe').count() === 1, 'Explicit play creates only one player');
      assert((await section.locator('iframe').getAttribute('src')).startsWith(`https://www.youtube-nocookie.com/embed/${sources[i]}?`), 'Play loads the selected published video');
      const close = section.locator('[data-video-stop]:visible');
      await close.press('Escape');
      assert(await section.locator('iframe').count() === 0, 'Escape from the player controls stops and removes the video');
      assert(await play.evaluate(el => el === document.activeElement), 'Closing restores keyboard focus to the matching play button');
    }
    await section.locator('[data-video-play]').nth(0).click();
    await section.locator('[data-video-play]').nth(1).click();
    assert(await section.locator('iframe').count() === 1, 'Switching examples stops the previous player');
    await page.locator('#projects-library > summary').click();
    await section.locator('iframe').waitFor({ state: 'detached' });
    assert(await section.locator('iframe').count() === 0, 'Closing the gallery stops hidden playback');
    await page.locator('#projects-library > summary').click();
    await section.locator('.video-project-course').nth(1).click();
    await selected(page, 'create');
    assert((await page.locator('#selOutcome').innerText()).includes('30 секунд'), 'Video example leads to the existing bounded first-project outcome');
  } finally {
    await page.context().unroute(pattern, fixture);
  }
}

await mkdir(artifacts, { recursive: true });
let browser;
let activePage;
let activeWidth;
try {
  await startServer();
  browser = await chromium.launch({ headless: true });
  for (const [width, height] of [[1440, 960], [390, 844], [320, 740]]) {
    activeWidth = width;
    const context = await browser.newContext({
      viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 1,
      permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true
    });
    await schoolEntry(context, width);
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', dialog => { errors.push('Unexpected dialog: ' + dialog.message()); void dialog.dismiss(); });
    const response = await page.goto(base, { waitUntil: 'domcontentloaded' });
    assert(response?.status() === 200, 'Page returns HTTP 200');
    await page.locator('#programList .program').first().waitFor({ state: 'attached' });
    assert(sameMembers(await ids(page.locator('#programList .program')), programIds), 'All 24 programs are available');
    const trackNumbers = await page.locator('#programList .program').evaluateAll(cards => Object.fromEntries(cards.map(card => [card.dataset.program, card.querySelector('.n').textContent.match(/ТРЕК\s*(\d+)/)?.[1]])));
    for (const [index, id] of programIds.entries()) assert(Number(trackNumbers[id]) === index + 1, `Track number stays stable: ${id}`);
    assert(!(await page.locator('#selected').isVisible()) && !(await page.locator('#results').isVisible()), 'Fresh entry does not claim the visitor already selected a program');
    assert(!new URL(page.url()).searchParams.has('program'), 'Fresh entry does not manufacture a selection in the URL');
    assert(!(await page.locator('#selectionDock').isVisible()), 'Fresh entry has no sticky selection action');
    assert(await page.locator('#headerAction').getAttribute('href') === '#courses', 'Fresh header opens the visible course catalogue');
    if (width === 1440) { await schoolMetadata(page); await responsivePageBounds(page); }
    await schoolNavigationAccess(page, width);
    await compactLanding(page, width);
    await screenshot(page, width, 'hero');
    await screenshot(page, width, 'quiz', '#selector');

    await clickWithoutJump(page, '#goals [data-goal="visual"]', 'Goal choice');
    const interests = await page.locator('#interests [data-interest]').evaluateAll(elements => elements.map(el => el.dataset.interest));
    assert(sameMembers(interests, groups.visual), 'Visual goal narrows the topic choice');
    await clickWithoutJump(page, '#interests [data-interest="space"]', 'First topic choice');
    await clickWithoutJump(page, '#interests [data-interest="furniture"]', 'Revised topic choice');
    const level = page.locator('#levels [data-level="basic"]');
    await level.focus();
    await page.keyboard.press('Space');
    assert(await level.getAttribute('aria-pressed') === 'true', 'Experience can be selected by keyboard');
    assert(await level.evaluate(el => document.activeElement === el), 'Experience button retains keyboard focus');
    await page.locator('#levels [data-level="zero"]').focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#levels [data-level="zero"]').getAttribute('aria-pressed') === 'true', 'Experience can be revised by keyboard');
    const pace = page.locator('#paces [data-pace="light"]');
    await pace.focus();
    await page.keyboard.press('Enter');
    assert(await pace.getAttribute('aria-pressed') === 'true', 'Pace can be selected by keyboard');
    await page.locator('#showRecommendation').focus();
    await page.keyboard.press('Enter');
    await selected(page, 'furniture');
    assert(await page.locator('#results').isVisible(), 'Submit reveals the recommendation');
    assert(await page.locator('#resultTitle').evaluate(el => document.activeElement === el), 'Submit focuses the recommendation heading');
    assert((await page.locator('#selOutcome').innerText()).includes('3D-модель'), 'Furniture program preserves its digital model deliverable');
    await screenshot(page, width, 'result', '#results');
    await comparison(page);
    const candidates = await ids(page.locator('#recommendationList .program'));
    const keyboardProgram = candidates[1];
    await revealTarget(page, '#programList');
    if (await page.locator('#showAllPrograms').isVisible()) await page.locator('#showAllPrograms').click();
    await page.locator(`#programList [data-program="${keyboardProgram}"]`).focus();
    await page.keyboard.press('Space');
    await selected(page, keyboardProgram);
    assert(await page.locator('#selTitle').evaluate(el => document.activeElement === el), 'Keyboard card activation focuses the selected plan');
    for (const list of ['programList', 'recommendationList']) {
      assert((await ids(page.locator(`#${list} .program[aria-pressed="true"]`))).join('|') === keyboardProgram, `Keyboard choice updates the selected card in ${list}`);
    }
    assert(await page.locator('#results').isVisible() && (await ids(page.locator('#recommendationList .program'))).join('|') === candidates.join('|'), 'Keyboard choice preserves recommended alternatives');
    await page.locator('#recommendationList [data-program="furniture"]').click();
    await selected(page, 'furniture');
    await screenshot(page, width, 'selected', '#selected');
    await curriculumPresentation(page, width, 'furniture');
    await contact(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await selected(page, 'furniture');
    assert(new URL(page.url()).searchParams.get('pace') === 'light', 'Selected route survives reload');
    await preservedContent(page, width === 1440);
    await awakeningScreenshots(page, width);
    await catalogPresentation(page, width);
    await catalogSearch(page, width);
    await booksRoute(page, width);
    await designLabRoute(page, width);
    await websiteChoice(page, width);
    await conversionFlow(page, width);
    await navigatorRoute(page, width);
    await mentorExample(page, width);
    await parentResultGallery(page, width);
    await publishedVideoProjects(page, width);
    if (width === 390) await cosmosExample(page, width);
    await studioPortfolio(page, width);
    await landingSites(page, width);
    await courseEnquiry(page, width);
    await careerResearch(page, width);
    await neuralCourses(page, width);
    await neuralNetworks(page, width);
    if (width === 1440) {
      await schoolNavigation(page);
      await historySelection(page);
      await desktopRegressions(page);
      await pdfLoadingAndRetry(context, width);
    }
    await vibeRoute(page, width);
    if (width === 320) await selectedBreakpointChecks(page);
    await noOverflow(page, 'final');
    await page.goto(new URL('3d-checks.html', base).href, {waitUntil:'domcontentloaded'});
    assert(await page.locator('.matrix tbody tr').count() === 26, '3D verification matrix includes all 26 checks');
    await page.locator('#areaFilter').selectOption('Программа');
    assert(await page.locator('.matrix tbody tr:visible').count() === 6, 'Matrix filters by learning program');
    await page.locator('#statusFilter').selectOption('not_run');
    assert(await page.locator('#empty').isVisible(), 'Empty matrix filter explains the result');
    await page.locator('#areaFilter').selectOption('all');
    assert(await page.locator('.matrix tbody tr:visible').count() === 2, 'Physical-device and other-browser checks remain explicitly unrun');
    await page.locator('#statusFilter').selectOption('all');
    await screenshot(page, width, '3d-check-matrix');
    assert(errors.length === 0, 'No browser JavaScript errors: ' + errors.join('; '));
    console.log(`PASS ${width}x${height}: guided choice, vibe course/CRM, book route, comparison, compact Navigator choice, mentor verification example, parent result gallery${width === 390 ? ' and interactive space website' : ''}, web-studio portfolio and three examples, six neural-network architectures and 23 stage explanations, contact draft, real PDF contents/links and idea isolation, preserved gallery/notebook/lab content and responsive layout`);
    await context.close();
    activePage = undefined;
  }
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    await activePage.screenshot({ path: `${artifacts}/ai-path-${activeWidth}-failure.png`, fullPage: true, animations: 'disabled' }).catch(() => {});
  }
  throw error;
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}


