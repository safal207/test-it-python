import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';
import { startSite, browserOptions } from './qa/site.mjs';
import { WIDTH, DEPTH, tiles, herringbone } from '../dist/commerce-hub/room3d/floor-layout.js';

const require = createRequire(import.meta.url);
const site = await startSite();
const out = 'artifacts/ai-path-commerce';
const results = [];
let browser;
async function readDownload(page, selector, name) {
  const pending = page.waitForEvent('download');
  await page.locator(selector).click();
  const download = await pending;
  assert.equal(download.suggestedFilename(), name);
  return readFile(await download.path(), 'utf8');
}
async function inspect(page, name, width) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `${name} ${width}px overflow`);
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const audit = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
  const row = { demo: name, width, violations: audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })), manualReview: audit.incomplete.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })) };
  results.push(row);
  await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  assert.deepEqual(row.violations, [], 'WCAG A/AA violations');
}

function verifyFloorLayout() {
  for (const [id, size] of [[3, .6], [6, .6], [12, .6], [13, .3]]) {
    const cols = new Set(), rows = new Set();
    tiles(id, (x, y, side) => {
      assert.equal(side, size);
      cols.add(x);
      rows.add(y);
    });
    assert.equal(cols.size, Math.ceil(WIDTH / size));
    assert.equal(rows.size, Math.ceil(DEPTH / size));
  }
  const planks = [];
  herringbone((x, y, w, h, upright) => {
    assert.deepEqual([w, h], upright ? [.15, .75] : [.75, .15]);
    planks.push({x, y, w, h});
  });
  // Invert the 45 degree rotation and check all the way to the cut edges.
  for (let u = -WIDTH / 2 + .011; u < WIDTH / 2; u += .029) {
    for (let v = -DEPTH / 2 + .017; v < DEPTH / 2; v += .029) {
      const px = (u - v) / Math.SQRT2, py = (u + v) / Math.SQRT2;
      let hits = 0;
      for (const p of planks) {
        if (px >= p.x && px < p.x + p.w && py >= p.y && py < p.y + p.h) hits++;
      }
      assert.equal(hits, 1, `Gap or overlap at ${u}, ${v}`);
    }
  }
}

async function verifyRoomSwipe(page, canvas) {
  // Chromium touch input exercises browser scrolling, unlike synthetic DOM events.
  const touch = await page.context().newCDPSession(page);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  async function swipe(dx, dy) {
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', {type, touchPoints});
    await send('touchStart', [{x, y}]);
    for (let i = 1; i <= 5; i++) await send('touchMove', [{x: x + dx * i / 5, y: y + dy * i / 5}]);
    await send('touchEnd', []);
  }
  const scroll = () => page.evaluate(() => window.scrollY);
  const initialY = await scroll();
  const initial = await canvas.screenshot();
  await swipe(20, 0);
  const small = await canvas.screenshot();
  assert(!initial.equals(small), 'Short horizontal swipe must rotate the room');
  await page.locator('#three-reset').click();
  await swipe(90, 0);
  assert(!small.equals(await canvas.screenshot()), 'Swipe distance must affect rotation');
  assert.equal(await scroll(), initialY);
  await swipe(0, -80);
  await expect.poll(scroll).toBeGreaterThan(initialY + 10);
  await touch.detach();
}

async function verifyStoreDesign(width) {
  const page = await browser.newPage({viewport: {width, height: 900}, hasTouch: width < 600, isMobile: width < 600});
  const requests = [], errors = [], failures = [];
  page.on('request', r => requests.push(r.url()));
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) failures.push(r.url()); });
  await page.goto(site.origin + '/commerce-hub/');
  await expect(page.getByRole('heading', {name: 'Дуб или плитка?'})).toBeVisible();
  for (const [selector, imageWidth] of [['.wow-wordmark',680],['.fit-portrait img',960],['.fit-wood',1100],['.fit-scene>img:first-child',1100]]) {
    await expect.poll(() => page.locator(selector).evaluate(img => img.naturalWidth)).toBe(imageWidth);
  }
  await expect(page.getByRole('button',{name:'Смотреть каталог',exact:true})).toBeVisible();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'Storefront horizontal overflow');
  assert(!requests.some(url => url.includes('/vendor/') || url.includes('.glb') || url.includes('.mp4')), 'Storefront must defer 3D and video');
  const layout = await page.evaluate(() => {
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const a=rect('.fit-scene'),b=rect('.fit-config'),c=rect('.fit-portrait img'),d=rect('.fit-film');
    return {sceneBottom:a.bottom,actionsTop:b.top,sceneRight:a.right,actionsLeft:b.left,
      introAbove:Math.max(c.bottom,d.bottom)<=a.top+1 && d.right<=document.documentElement.clientWidth+1};
  });
  assert(layout.introAbove,'The shopper and video button must appear above the room');
  if(width<=800) assert(layout.sceneBottom <= layout.actionsTop+1,'Mobile CTA must follow the photo');
  else assert(layout.sceneRight <= layout.actionsLeft+1,'Desktop CTA must sit right of photo');
  const fitShopper=page.locator('.fit-portrait img'), slider=page.locator('.fit-drag');
  await expect(fitShopper).toBeInViewport();
  await expect(fitShopper).toHaveAttribute('src','media/try-on/doubt.webp');
  await expect(page.locator('.fit-film')).toContainText('Как я выбрала пол?');
  await expect(slider).toHaveValue('50');
  await page.screenshot({path:out+'/store-wow-'+width+'.png',animations:'disabled'});
  // Inspect the same event turn: the input tracks the target immediately, while only
  // the visual divider interpolates. A slider move cancels any in-flight tween.
  const scene = page.locator('.fit-scene');
  const selectOak = () => page.locator('.fit-tile[data-product="10"]').evaluate(button => {
    button.click();
    return document.querySelector('.fit-scene').style.getPropertyValue('--fit-animated-pos');
  });
  assert.equal(await selectOak(), '50.00%', 'The button starts from the displayed split');
  await expect(slider).toHaveValue('100');
  await expect.poll(() => scene.evaluate(node => node.style.getPropertyValue('--fit-animated-pos'))).toBe('');
  await expect(page.locator('.fit-tile[data-product="10"]')).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Сравнить оба покрытия снова'}).click();
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  assert.equal(await scene.evaluate(node => node.style.getPropertyValue('--fit-animated-pos')), '', 'Keyboard slider cancels the tween');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await selectOak(), '', 'Reduced motion switches instantly');
  await expect(slider).toHaveValue('100');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('99');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(() => { localStorage.removeItem('commerce-fit-v1'); sessionStorage.clear(); });
  await page.reload();
  await expect(slider).toHaveValue('50');
  for(const [key,id,pic,film,price] of [['End',10,'choice','wood',/63\s*580/],['Home',3,'choice-slate','graph',/48\s*180/]]){
    await slider.press(key);
    await expect(page.locator('.fit-room')).toHaveAttribute('href','room.html?product='+id);
    await expect(fitShopper).toHaveAttribute('src','media/try-on/'+pic+'.webp');
    await expect(page.locator('.fit-dialog video')).toHaveAttribute('src','media/try-on/'+film+'.mp4');
    await expect(page.locator('.fit-add')).toContainText(price);
  }
  await expect(page.locator('.fit-film')).toContainText('Беру графит!');
  await page.locator('#fit-area').fill('0');
  await expect(page.locator('.fit-add')).toBeDisabled();
  await page.locator('#fit-area').fill('18,5');
  await expect(page.locator('.fit-add')).toContainText(/45\s*990/);
  await page.locator('.fit-add').click();
  const fitCart=page.getByRole('dialog',{name:'Корзина',exact:true});
  await expect(fitCart.locator('.cart-row')).toContainText(/21\s*м²/);
  await expect(fitCart.locator('.cart-total-line strong')).toHaveText('45 990 ₽');
  const counts=await page.evaluate(()=>JSON.parse(localStorage.getItem('commerce-fit-v1')));
  assert.deepEqual([counts.visit,counts.compare,counts.choose,counts.add],[1,1,1,1]);
  await fitCart.getByRole('button',{name:'Удалить: Камень графит',exact:true}).click();
  await expect(fitCart.locator('.cart-row')).toHaveCount(0);
  await fitCart.getByRole('button',{name:'Закрыть',exact:true}).click();
  await page.reload();
  await page.getByRole('button',{name:'Смотреть каталог',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Выберите материал'})).toBeVisible();
  const card = page.locator('.catalog .product').filter({has:page.getByRole('button',{name:'Дуб скандинавский',exact:true})});
  const badge = card.locator('.photo-view');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('0');
  await expect(badge.locator('svg')).toBeVisible();
  const geometry = await card.evaluate(el => {const a=el.querySelector('.photo-view').getBoundingClientRect();const b=el.querySelector('.card-picture').getBoundingClientRect();const c=el.querySelector('.photo-action').getBoundingClientRect();return a.left>=b.left && a.right<=b.right && a.top>=b.top && a.bottom<=b.bottom && a.right<=c.left;});
  assert(geometry,'View badge must stay inside the photo and not overlap actions');
  await card.getByRole('button',{name:'Дуб скандинавский',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
  await expect(badge).toHaveText('1');
  await page.reload();
  await expect(badge).toHaveText('1');
  await expect(page.locator('.catalog .product').filter({has:page.getByRole('button',{name:'Дуб песочный, ёлочка',exact:true})}).locator('.photo-view')).toHaveText('0');
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({path: `${out}/store-views-${width}.png`,animations:'disabled'});
  const add=card.getByRole('button',{name:'В корзину 1 м²',exact:true});
  await expect(add).toBeVisible();
  await expect(add).toHaveAccessibleName('В корзину 1 м²');
  await expect(card.locator('.card-media')).toHaveAccessibleName(/Дуб скандинавский.*Иллюстрация интерьера/i);
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const nameAudit=await page.evaluate(()=>window.axe.run(document,{runOnly:{type:'rule',values:['label-content-name-mismatch']}}));
  assert.deepEqual(nameAudit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],'Visible label must match the accessible name');
  const buyGeometry=await card.evaluate(el=>{const a=el.querySelector('.card-picture').getBoundingClientRect();const b=el.querySelector('.cart-cta').getBoundingClientRect();const c=el.querySelector('.card-specs').getBoundingClientRect();return b.top>=a.bottom && b.top-a.bottom<180 && b.bottom<=c.top && b.height>=44;});
  assert(buyGeometry,'Quick add must be near the photo and before specifications');
  await add.scrollIntoViewIfNeeded();
  await expect(add).toHaveAttribute('data-shine-seen','1');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await add.evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
  await add.click();
  await expect(card.locator('.stepper strong')).toHaveText('1 м²');
  await expect(page.locator('.cart-button')).toContainText('1 790');
  await page.reload();
  await expect(card.locator('.stepper strong')).toHaveText('1 м²');
  await card.getByRole('button',{name:'Уменьшить Дуб скандинавский',exact:true}).click();
  await expect(add).toBeVisible();
  await expect(card.getByRole('button',{name:'Рассчитать количество: Дуб скандинавский',exact:true})).toBeVisible();
  await expect(page.locator('.catalog .product').filter({has:page.getByRole('button',{name:'Терракота матовая',exact:true})}).locator('.cart-cta')).toHaveCount(0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= document.documentElement.clientWidth+1),'Cart controls must fit viewport');
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({path: `${out}/store-cart-cta-${width}.png`,animations:'disabled'});
  // Both catalog layouts share the same products, filters, favorites and cart.
  const layoutSwitch=page.getByRole('group',{name:'Вид каталога',exact:true});
  const gridMode=layoutSwitch.getByRole('button',{name:'Сетка',exact:true});
  const feedMode=layoutSwitch.getByRole('button',{name:'Лента',exact:true});
  const catalog=page.locator('.catalog .products');
  await expect(gridMode).toHaveAttribute('aria-pressed','true');
  await expect(catalog).not.toHaveClass(/products-feed/);
  const numberOfProducts=await catalog.locator('.product').count();
  await feedMode.click();
  await expect(feedMode).toHaveAttribute('aria-pressed','true');
  await expect(catalog).toHaveClass(/products-feed/);
  await expect(catalog.locator('.product')).toHaveCount(numberOfProducts);
  const feedGeometry=await catalog.evaluate(el=>{const cards=el.querySelectorAll('.product');const a=cards[0].getBoundingClientRect();const b=cards[1].getBoundingClientRect();const photo=cards[0].querySelector('.card-media').getBoundingClientRect();return {single:Math.abs(a.x-b.x)<1&&b.top>=a.bottom,ratio:photo.width/photo.height,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}});
  assert(feedGeometry.single && Math.abs(feedGeometry.ratio-.8)<.015 && !feedGeometry.overflow,'Feed must have one column of 4:5 media');
  await expect(card.locator('.photo-view')).toHaveText('1');
  await add.click();
  await expect(card.locator('.stepper strong')).toHaveText('1 м²');
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({path:`${out}/store-feed-${width}.png`,animations:'disabled'});
  await page.reload();
  await expect(feedMode).toHaveAttribute('aria-pressed','true');
  await expect(card.locator('.stepper strong')).toHaveText('1 м²');
  const categories=page.getByRole('group',{name:'Категории товаров',exact:true});
  await categories.getByRole('button',{name:'Ламинат',exact:true}).click();
  await expect(catalog.locator('.product')).toHaveCount(4);
  await gridMode.click();
  await expect(gridMode).toHaveAttribute('aria-pressed','true');
  await expect(catalog).not.toHaveClass(/products-feed/);
  await expect(catalog.locator('.product')).toHaveCount(4);
  await expect(card.locator('.stepper strong')).toHaveText('1 м²');
  await categories.getByRole('button',{name:'Покрытия',exact:true}).click();
  await expect(catalog.locator('.product')).toHaveCount(numberOfProducts);
  // Detail photo: 4:5 portrait, local social state, share and fixed calculated purchase.
  const herring=page.locator('.catalog .product').filter({has:page.getByRole('button',{name:'Дуб песочный, ёлочка',exact:true})});
  await herring.getByRole('button',{name:'Дуб песочный, ёлочка',exact:true}).click();
  const detail=page.getByRole('dialog',{name:'Дуб песочный, ёлочка',exact:true});
  const social=detail.getByRole('group',{name:'Действия с фото',exact:true});
  const portrait=detail.locator('.detail-sample');
  await expect(social.locator('.photo-view-count')).toHaveText('1');
  const media=await portrait.boundingBox();
  assert(Math.abs(media.width/media.height-.8)<.015,'Detail photo must have portrait 4:5 ratio');
  const purchase=detail.getByRole('button',{name:'В корзину · 63 580 ₽',exact:true});
  await expect(purchase).toBeInViewport();
  await social.getByRole('button',{name:'Лайк: Дуб песочный, ёлочка',exact:true}).click();
  await expect(social.getByRole('button',{name:'Убрать лайк: Дуб песочный, ёлочка',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(social.locator('.detail-like-count')).toHaveText('1');
  await social.getByRole('button',{name:'Поделиться: Дуб песочный, ёлочка',exact:true}).click();
  const share=page.getByRole('dialog',{name:'Поделиться товаром',exact:true});
  await expect(share).toBeVisible();
  await expect(share.locator('#share-message')).toHaveValue(/commerce-hub\/share\/10\.html/);
  await share.getByRole('button',{name:'Закрыть',exact:true}).click();
  await expect(detail).toBeVisible();
  await expect(social.locator('.photo-view-count')).toHaveText('1');
  await expect(social.locator('.detail-like-count')).toHaveText('1');
  await detail.getByRole('button',{name:'Фактура',exact:true}).click();
  await expect(portrait).toHaveClass(/detail-is-zoomed/);
  await detail.getByRole('button',{name:'Интерьер',exact:true}).click();
  await expect(portrait).not.toHaveClass(/detail-is-zoomed/);
  await detail.locator('.cart-content').evaluate(el=>el.scrollTop=0);
  await page.screenshot({path:`${out}/store-detail-reels-${width}.png`,animations:'disabled'});
  await detail.locator('.cart-content').evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(purchase).toBeInViewport();
  await detail.getByLabel('Площадь, м²').fill('0');
  await expect(detail.locator('.detail-add')).toBeDisabled();
  await detail.getByLabel('Площадь, м²').fill('20');
  await expect(purchase).toBeEnabled();
  await purchase.click();
  const detailCart=page.getByRole('dialog',{name:'Корзина',exact:true});
  await expect(detailCart.locator('.cart-row').filter({hasText:'Дуб песочный, ёлочка'}).locator('.stepper strong')).toHaveText('22 м²');
  await detailCart.getByRole('button',{name:'Закрыть',exact:true}).click();
  await expect(herring.locator('.photo-view-count')).toHaveText('1');
  await expect(herring.getByRole('button',{name:'Убрать лайк: Дуб песочный, ёлочка',exact:true})).toHaveAttribute('aria-pressed','true');
  // Share preview and transfer of calculated quantity.
  await page.goto(site.origin+'/commerce-hub/share/7.html?v=2');
  await expect(page.getByRole('heading',{name:'Подложка 2 мм',exact:true})).toBeVisible();
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content',/preview-7-v2\.jpg$/);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content',/690 ₽/);
  await expect.poll(()=>page.locator('article img').evaluate(img=>img.naturalWidth)).toBe(640);
  await page.getByLabel('Площадь, м²').fill('40');
  await expect(page.locator('#underlay-total')).toContainText('5 рул.');
  await expect(page.locator('#underlay-total')).toContainText('3 450 ₽');
  await page.getByRole('link',{name:'Посмотреть и рассчитать',exact:true}).click();
  const underlay=page.getByRole('dialog',{name:'Подложка 2 мм',exact:true});
  await expect(underlay.getByLabel('Площадь, м²')).toHaveValue('40');
  await expect(underlay.locator('.detail-total')).toHaveText('5 рул. · 3 450 ₽');
  await expect(underlay.locator('.underlay-photo')).toBeVisible();
  await underlay.getByRole('button',{name:'Поделиться: Подложка 2 мм',exact:true}).click();
  const underlayShare=page.getByRole('dialog',{name:'Поделиться товаром',exact:true});
  await expect(underlayShare.locator('.share-price')).toHaveText('690 ₽ / рул.');
  await expect(underlayShare.locator('.underlay-photo')).toBeVisible();
  await expect(underlayShare.locator('#share-message')).toHaveValue(/share\/7\.html\?v=2/);
  await underlayShare.getByRole('button',{name:'Закрыть',exact:true}).click();
  await underlay.getByRole('button',{name:'Закрыть',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // A product deep link intentionally reopens the detail on reload.
  // Start the independent cart regression from the canonical catalog URL.
  await page.goto(site.origin+'/commerce-hub/');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Screenshot regression: long cart and optional cross-sell must never hide checkout.
  await page.setViewportSize({width,height:width<701?650:800});
  await page.evaluate(()=>localStorage.setItem('commerce-cart-v1',JSON.stringify({2:25,8:23,11:25})));
  await page.reload();
  await page.locator('.cart-button').click();
  const cart=page.getByRole('dialog',{name:'Корзина',exact:true});
  const checkout=cart.getByRole('button',{name:'Оформить заказ',exact:true});
  await expect(checkout).toBeInViewport();
  await expect(cart.locator('.cart-total-line strong')).toHaveText('150 870 ₽');
  await expect(cart.locator('.cart-row')).toHaveCount(3);
  await expect(cart.locator('.cart-photo img')).toHaveCount(3);
  const position=await checkout.boundingBox();
  await cart.locator('.cart-content').evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(checkout).toBeInViewport();
  assert(Math.abs((await checkout.boundingBox()).y-position.y)<2,'Checkout must stay fixed while cart scrolls');
  await cart.getByRole('button',{name:'Добавить подложку',exact:true}).click();
  await expect(cart.locator('.cart-total-line strong')).toHaveText('154 320 ₽');
  await expect(cart.locator('.cart-row')).toHaveCount(4);
  await expect(cart.getByRole('button',{name:'Добавить подложку',exact:true})).toHaveCount(0);
  await expect(checkout).toBeInViewport();
  await page.screenshot({path:`${out}/cart-sticky-${width}.png`,animations:'disabled'});
  await checkout.click();
  const form=page.getByRole('dialog',{name:'Оформление заказа',exact:true});
  const submit=form.getByRole('button',{name:'Подтвердить демо-заказ',exact:true});
  await expect(submit).toBeInViewport();
  await submit.click();
  await expect(form).toBeVisible();
  await form.getByPlaceholder('Тестовый покупатель').fill('Тест');
  await form.getByRole('button',{name:'Доставка',exact:true}).click();
  await submit.click();
  await expect(page.getByRole('dialog',{name:'Демо-заказ принят'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('commerce-cart-v1'))).toBe(null);
  await page.getByRole('button',{name:'Вернуться в каталог',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  await page.close();
  console.log(`PASS Commerce Hub storefront WOW ${width}px`);
}

async function verifyShopJourney(width) {
  const page=await browser.newPage({viewport:{width,height:width<600?760:900},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  const base=site.origin+'/commerce-hub/';
  const guide=page.locator('#floor-guide');
  const menu=page.getByRole('button',{name:'Меню',exact:true});
  const option=name=>guide.getByRole('button',{name,exact:true});
  const checkFit=async()=>assert(await page.evaluate(()=>{
    const dialog=document.querySelector('#floor-guide');
    return document.documentElement.scrollWidth<=document.documentElement.clientWidth+1&&(!dialog.open||dialog.scrollWidth<=dialog.clientWidth+1);
  }),'Guide or page overflow at '+width);
  await page.goto(base);
  await menu.click();
  await expect(guide).toBeVisible();
  await checkFit();
  await page.screenshot({path:out+'/menu-'+width+'.png'});
  await option('Подобрать пол').click();
  await option('SPC').click();
  await option('Светлый').click();
  await page.locator('#fg-limit').fill('2400');
  await expect(guide.getByRole('status')).toHaveText('Совпадений нет');
  await page.locator('#fg-limit').fill('3000');
  await page.locator('#fg-area').fill('18,5');
  await page.locator('#fg-reserve').fill('8');
  await expect(guide.locator('.fg-result')).toHaveCount(1);
  await expect(guide.locator('.fg-result')).toContainText(/57\s*800 ₽ за 20 м²/);
  await checkFit();
  await page.screenshot({path:out+'/finder-'+width+'.png'});
  await option('Примерить — Дуб песочный, ёлочка').click();
  await expect(page.locator('#chosen')).toHaveText('Дуб песочный, ёлочка');
  await menu.click();
  await option('Посмотреть слои').click();
  await expect(page.locator('#composition')).toBeInViewport();
  await page.locator('#peel').click();
  await expect(page.locator('#focus-layer')).toContainText('Декоративная плёнка');
  await page.locator('#swatches [data-id="3"]').click();
  await menu.click();
  await expect(guide.locator('.fg-current')).toContainText('Камень графит');
  await option('Рассчитать стоимость').click();
  const detail=page.getByRole('dialog',{name:'Камень графит',exact:true});
  await expect(detail.getByLabel('Площадь, м²')).toHaveValue('18.5');
  await expect(detail.getByLabel('Запас, %')).toHaveValue('8');
  await expect(detail.locator('.detail-total')).toContainText(/20 м² · 43\s*800/);
  await detail.locator('.detail-add').click();
  await expect(page.locator('.cart-row')).toContainText('Камень графит');
  await page.getByRole('button',{name:'Закрыть',exact:true}).click();
  await menu.click();
  await option('Каталог').click();
  await expect(page.locator('#catalog')).toBeInViewport();
  await page.goto(base+'#pick');
  await expect(guide).toBeVisible();
  await option('Сбросить фильтры').click();
  await expect(guide.locator('.fg-result')).toHaveCount(10);
  await page.keyboard.press('Escape');
  await expect(guide).not.toBeVisible();
  await checkFit();
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS Commerce Hub menu, finder, room, layers, dimensions and cart '+width+'px');
}


async function verifyRoom(width) {
  const page = await browser.newPage({viewport: {width, height: 900}, hasTouch: width < 600, isMobile: width < 600});
  const requests = [], errors = [];
  page.on('request', request => requests.push(request.url()));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(site.origin + '/commerce-hub/room.html');
  assert(!requests.some(url => /\/vendor\/|\.glb/.test(url)), 'Load the 3D engine and model only on demand');
  const panel = page.locator('#three-panel'), canvas = page.locator('#three-host canvas');
  const stage = name => page.locator('.stage').screenshot({path: `${out}/room-${width}-${name}.png`});
  await expect(page.locator('#finish polygon')).toHaveAttribute('fill','url(#laid)');
  await expect(page.locator('#floor-photo')).toHaveAttribute('href',/^data:image\/jpeg/);
  await expect(page.locator('#feel')).toContainText('теплее');
  await stage('interior');
  const sample=id=>page.locator('#swatches [data-id="'+id+'"]');
  const layers=page.locator('#cutaway [data-layer]');
  await sample(10).click();
  await expect(layers).toHaveCount(4);
  await page.locator('#composition').scrollIntoViewIfNeeded();
  await page.locator('#construction').screenshot({path:out+'/layers-'+width+'.png'});
  await page.locator('#peel').click();
  await page.locator('#peel').click();
  await expect(layers).toHaveCount(2);
  await expect(page.locator('#focus-layer')).toContainText('SPC-ядро');
  await page.locator('#magnify').click();
  await expect(page.locator('#enlarge')).toBeVisible();
  await page.locator('#zoom').press('End');
  await expect(page.locator('#zoom-value')).toHaveText('3×');
  await page.keyboard.press('Escape');
  await page.locator('#undo').click();
  await expect(layers).toHaveCount(3);
  await sample(3).click();
  await expect(layers).toHaveCount(2);
  await expect(page.locator('#feel')).toContainText('прохладной');
  await page.locator('#peel').click();
  await expect(layers).toHaveCount(1);
  await expect(page.locator('#layer-gap')).toBeDisabled();
  await page.locator('#peel').click();
  await expect(layers).toHaveCount(2);
  await page.locator('#furn-toggle').click();
  await expect(page.locator('#bare-room')).toHaveAttribute('href','media/loft/empty.webp');
  await page.locator('#split-toggle').click();
  await expect(page.locator('#finish-mask')).toHaveAttribute('width','540');
  await page.locator('#furn-toggle').click();
  await page.locator('#split-toggle').click();
  await sample(2).click();
  assert(!requests.some(url => /\/vendor\/|\.glb|garden\.webp/.test(url)), '3D is still lazy after using the showroom');
  await page.getByRole('button', {name: 'Открыть 3D'}).click();
  await expect(panel).toHaveAttribute('data-rendered', 'true', {timeout: 20000});
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveCSS('touch-action', 'pan-y');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '3D layout overflow');
  for (const [id, label] of [[0, 'Основание'], [2, '172 × 19,5'], [13, '30 × 30'], [3, '60 × 60'], [10, '75 × 15']]) {
    await page.locator(`#swatches [data-id="${id}"]`).click();
    await expect(panel).toHaveAttribute('data-finish', String(id));
    await expect(page.locator('#three-scale')).toContainText(label);
    if (width === 390 || width === 1440) await stage('home-' + id);
  }
  await stage('overview');
  if (width === 390) await verifyRoomSwipe(page, canvas);
  await page.locator('#three-close').click();
  await stage('detail');
  await page.locator('#furn-toggle').click();
  await page.locator('#split-toggle').click();
  await expect(panel).toHaveAttribute('data-furnished', 'false');
  await expect(panel).toHaveAttribute('data-coverage', '50');
  await stage('split');
  await page.locator('#three-reset').click();
  await page.locator('#three-toggle').click();
  await expect(page.locator('#scene')).toBeVisible();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`PASS Commerce Hub 3D ${width}px: lazy load, scale, camera, coverage and furniture`);
}

try {
  await mkdir(out, { recursive: true });
  browser = await chromium.launch(browserOptions);
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await context.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.scrollbarGutter = 'stable'; }));
    const page = await context.newPage();
    const errors = [], failures = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) failures.push(response.url()); });
    page.on('request', request => { if (!request.url().startsWith(site.origin + '/') && !request.url().startsWith('blob:')) external.push(request.url()); });

    await page.goto(site.base + 'examples/pocitel.html');
    await expect(page.locator('#selection-total')).toHaveText('0 TL');
    assert(await page.locator('#save-selection').isDisabled());
    await page.locator('#try-breakfast').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#selection-total')).toHaveText('805 TL');
    await expect(page.locator('#selection-saving')).toHaveText('Выгода: 40 TL');
    await expect(page.locator('#selection-count')).toHaveText('Сочетаний: 2');
    await expect(page.locator('#budget-status')).toContainText('осталось 95 TL');
    await expect(page.locator('[data-quantity-id="classic"][data-action="less"]')).toBeFocused();
    await page.locator('[data-quantity-id="classic"][data-action="more"]').click();
    await expect(page.locator('#selection-total')).toHaveText('1150 TL');
    await expect(page.locator('#budget-status')).toContainText('Выше бюджета на 250 TL');
    await expect(page.locator('[data-quantity-id="classic"][data-action="more"]')).toBeFocused();
    await page.locator('[data-filter="fresh"]').click();
    await expect(page.locator('.pairing:visible')).toHaveCount(1);
    await expect(page.locator('#selection-total')).toHaveText('1150 TL');
    await page.locator('#selection-budget').fill('-1');
    await expect(page.locator('#budget-status')).toContainText('Укажите бюджет');
    await page.locator('#selection-budget').fill('');
    await expect(page.locator('#budget-status')).toContainText('Укажите бюджет');
    await page.locator('#selection-budget').fill('1200');
    const breakfast = await readDownload(page, '#save-selection', 'pocitel-breakfast.txt');
    assert.match(breakfast, /Турецкая классика: 2 × 345 TL = 690 TL/);
    assert.match(breakfast, /Итого: 1150 TL/);
    assert.match(breakfast, /Выгода по предоставленному меню: 55 TL/);
    assert.match(breakfast, /осталось 50 TL/);
    assert.match(breakfast, /заказ не отправлен/);
    await inspect(page, 'pocitel', width);
    // Quantity limit and zero removal also have to update the original card.
    for (let n = 2; n < 12; n++) await page.locator('[data-quantity-id="classic"][data-action="more"]').click();
    assert(await page.locator('[data-quantity-id="classic"][data-action="more"]').isDisabled());
    for (let n = 12; n > 0; n--) await page.locator('[data-quantity-id="classic"][data-action="less"]').click();
    await expect(page.locator('#selection-total')).toHaveText('460 TL');
    await expect(page.locator('[data-pairing="classic"]')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#clear-selection').click();
    await expect(page.locator('[data-pairing="fresh"]')).toBeFocused();
    await expect(page.locator('#selection-total')).toHaveText('0 TL');
    assert(await page.locator('#save-selection').isDisabled());

    await page.goto(site.base + 'vibe-coding/crm-demo.html');
    await expect(page.locator('#leadCount')).toHaveText('5');
    await page.locator('#startScenario').click();
    await expect(page.locator('#leadCount')).toHaveText('6');
    await expect(page.locator('#activeCount')).toHaveText('5');
    await expect(page.locator('#advanceScenario')).toBeFocused();
    const activeBefore = await page.locator('#pipelineValue').innerText();
    assert.match(activeBefore.replace(/\s/g, ''), /77000/);
    for (const stage of ['qualified', 'demo', 'proposal', 'won']) {
      await page.locator('#advanceScenario').click();
      await expect(page.locator('#rows select').last()).toHaveValue(stage);
      if (stage === 'demo') await expect(page.locator('#rows .next-input').last()).toHaveValue('Зафиксировать объём и учебное предложение');
    }
    await expect(page.locator('#activeCount')).toHaveText('4');
    assert.match((await page.locator('#pipelineValue').innerText()).replace(/\s/g, ''), /52000/);
    await expect(page.locator('#scenarioExport')).toBeFocused();
    await expect(page.locator('#scenarioResult')).toContainText('не реальная продажа');
    const report = await readDownload(page, '#scenarioExport', 'crm-landing-case.txt');
    assert.match(report, /Стадия: Успех/);
    assert.match(report, /Учебный макет передан/);
    await page.locator('#filterStage').selectOption('won');
    await expect(page.locator('#rows [data-lead-id]:visible')).toHaveCount(1);
    await page.locator('#searchLeads').fill('нет-такого-проекта');
    await expect(page.locator('.filter-empty')).toContainText('Совпадений нет');
    await page.locator('#searchLeads').fill('');
    await page.locator('#filterStage').selectOption('all');
    const next = page.locator('#rows .next-input').first();
    await next.fill('=HYPERLINK("https://example.invalid")');
    await next.press('Tab');
    const csv = await readDownload(page, '#export', 'ai-path-demo-crm.csv');
    assert.match(csv, /"'=HYPERLINK\(""https:\/\/example.invalid""\)"/);
    await page.reload();
    await expect(page.locator('#rows .next-input').first()).toHaveValue('=HYPERLINK("https://example.invalid")');
    await expect(page.locator('#scenarioResult')).toBeVisible();
    const firstStage = page.locator('#rows select').first();
    await firstStage.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(firstStage).toHaveValue('lost');
    await expect(firstStage).toBeFocused();
    await page.locator('#filterStage').selectOption('won');
    await inspect(page, 'crm', width);
    await page.locator('#reset').click();
    await expect(page.locator('#leadCount')).toHaveText('5');
    await expect(page.locator('#scenarioResult')).toBeHidden();
    await expect(page.locator('#filterStage')).toHaveValue('all');
    await expect(page.locator('#rows [data-lead-id]:visible')).toHaveCount(5);
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    assert.deepEqual(external, []);
    await context.close();
    console.log(`PASS commerce demos ${width}px: quantities, budget, receipts, CRM stages/filter/persistence, CSV injection, keyboard, WCAG, overflow and network`);
  }
  await browser.close();
  verifyFloorLayout();
  browser = await chromium.launch({ ...browserOptions, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const width of [320, 390, 1440]) { await verifyStoreDesign(width); await verifyRoom(width); await verifyShopJourney(width); }
} finally {
  await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
  await browser?.close();
  await site.close();
}
