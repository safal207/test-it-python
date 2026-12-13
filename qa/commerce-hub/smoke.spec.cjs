const { test, expect } = require('@playwright/test');

const base = process.env.COMMERCE_URL || 'https://safal207.github.io/test-it-python/commerce-hub/';
const oak = 'Дуб скандинавский';
const errors = new WeakMap(), mutations = new WeakMap();
test.use({ viewport: { width: 1280, height: 900 }, launchOptions: { args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] } });
test.beforeEach(async ({ page }) => {
  const err = [], writes = [];
  errors.set(page, err); mutations.set(page, writes);
  page.on('pageerror', e => err.push(e.message));
  // Safety gate: no network writes, even if a future checkout implementation changes.
  await page.context().route('**/*', route => {
    const req = route.request();
    if (!['GET','HEAD','OPTIONS'].includes(req.method())) {
      writes.push(req.method() + ' ' + req.url());
      return route.abort();
    }
    return route.continue();
  });
});
test.afterEach(async ({ page }) => {
  expect(mutations.get(page), 'No outgoing mutation requests').toEqual([]);
  expect(errors.get(page), 'No uncaught page errors').toEqual([]);
});
async function open(page, path = '') {
  const response = await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
}
const card = page => page.locator('#catalog article.product').filter({ has: page.getByRole('button', { name: oak, exact: true }) });
const cart = page => page.getByRole('dialog', { name: 'Корзина', exact: true });
const total = dialog => dialog.locator('.cart-total-line strong');
async function addOak(page) {
  await card(page).getByRole('button', { name: 'В корзину 1 м²', exact: true }).click();
}

test('catalog: grid, image, category, search, price sort and feed', async ({ page }) => {
  await open(page);
  await expect(page.locator('#catalog article.product')).toHaveCount(10);
  await card(page).scrollIntoViewIfNeeded();
  await expect.poll(() => card(page).locator('img.floor-photo').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Ламинат', exact: true }).click();
  await expect(page.locator('#catalog article.product')).toHaveCount(4);
  const search = page.getByRole('textbox', { name: 'Поиск материала' });
  if (!(await search.isVisible())) {
    await page.getByRole('button', { name: 'Поиск и сортировка' }).click();
  }
  await expect(search).toBeVisible();
  await search.fill('скандинавский');
  await expect(page.locator('#catalog article.product')).toHaveCount(1);
  await expect(card(page)).toBeVisible();
  await search.clear();
  await page.getByRole('combobox', { name: 'Сортировка' }).selectOption('asc');
  await expect(page.locator('#catalog article.product').first().locator('.product-title')).toHaveText('Ясень светлый');
  await page.getByRole('button', { name: 'Лента', exact: true }).click();
  await expect(page.locator('.products-feed')).toBeVisible();
  await page.getByRole('button', { name: 'Сетка', exact: true }).click();
  await expect(page.locator('.products-feed')).toHaveCount(0);
});

test('cart: add, increment, persistence, remove', async ({ page }) => {
  await open(page);
  await addOak(page);
  await page.locator('.cart-button').click();
  const dialog = cart(page);
  await expect(dialog).toBeVisible();
  await expect(total(dialog)).toHaveText(/1\s?790/);
  await dialog.getByRole('button', { name: 'Увеличить ' + oak }).click();
  await expect(total(dialog)).toHaveText(/3\s?580/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.cart-button').click();
  await expect(total(dialog)).toHaveText(/3\s?580/);
  await dialog.getByRole('button', { name: 'Удалить: ' + oak }).click();
  await expect(dialog.getByText('В корзине пока нет товаров.')).toBeVisible();
});

test('calculator: invalid area, 20 m² + 10% = 22 m², price and transfer', async ({ page }) => {
  await open(page);
  await card(page).getByRole('button', { name: 'Рассчитать количество: ' + oak }).click();
  const dialog = page.getByRole('dialog', { name: oak });
  await expect(dialog.getByRole('heading', { name: 'Калькулятор материала' })).toBeVisible();
  const area = dialog.getByLabel('Площадь, м²');
  const reserve = dialog.getByLabel('Запас, %');
  await area.fill('0');
  await expect(dialog.locator('.detail-add')).toBeDisabled();
  await area.fill('20'); await reserve.fill('10');
  await expect(dialog.locator('.calc-result')).toHaveText(/22 м².*39\s?380/);
  await dialog.locator('.detail-add').click();
  await expect(total(cart(page))).toHaveText(/39\s?380/);
});

test('room: material selection, split, furniture, layers and calculator link', async ({ page }) => {
  await open(page, 'room.html?product=2');
  await expect(page.locator('#chosen')).toHaveText(oak);
  await expect(page.locator('#finish polygon').first()).toBeAttached();
  await page.locator('#swatches').getByRole('button', { name: 'Камень графит', exact: true }).click();
  await expect(page.locator('#chosen')).toHaveText('Камень графит');
  await expect(page.locator('#price')).toHaveText(/2\s?190/);
  await page.locator('#split-toggle').click();
  await expect(page.locator('#split')).toHaveValue('50');
  await expect(page.locator('#finish-mask')).toHaveAttribute('width', '540');
  await page.locator('#furn-toggle').click();
  await expect(page.locator('#furn-toggle')).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('#furniture')).toBeHidden();
  await expect(page.locator('#layers button')).toHaveCount(2);
  await page.locator('#quote-link').click();
  await expect(page.getByRole('dialog', { name: 'Камень графит' }).getByRole('heading', { name: 'Калькулятор материала' })).toBeVisible();
});

test('3D room: WebGL model opens, camera and fallback to diagram', async ({ page }) => {
  test.setTimeout(90000);
  await open(page, 'room.html?product=2');
  await expect(page.locator('#three-toggle')).toBeVisible({ timeout: 20000 });
  await page.locator('#three-toggle').click();
  await expect(page.locator('#three-panel')).toBeVisible({ timeout: 45000 });
  const canvas = page.locator('#three-host canvas');
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate(c => c.width > 0 && c.height > 0)).toBe(true);
  await page.locator('#three-left').click();
  await page.locator('#three-reset').click();
  await page.locator('#three-toggle').click();
  await expect(page.locator('#scene')).toBeVisible();
  await expect(page.locator('#three-panel')).toBeHidden();
});

test('mobile: visible checkout CTA, test order, no payment or external data', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await open(page, '?telegram=1');
  await expect(page.getByText('Telegram Mini App · демо-режим')).toBeVisible();
  await addOak(page);
  await page.locator('.cart-button').click();
  const dialog = cart(page);
  await expect(total(dialog)).toHaveText(/1\s?790/);
  const cta = dialog.getByRole('button', {name:'Оформить заказ',exact:true});
  await expect(cta).toBeVisible();
  await expect(cta).toBeInViewport();
  await cta.click();
  const checkout = page.getByRole('dialog',{name:'Оформление заказа'});
  await expect(checkout.getByText('Только демонстрация. Не вводите реальные персональные данные.')).toBeVisible();
  await checkout.getByLabel('Имя (тестовое)').fill('QA TEST ONLY');
  await checkout.getByRole('button', {name:'Доставка',exact:true}).click();
  await expect(checkout.getByRole('button',{name:'Доставка',exact:true})).toHaveAttribute('aria-pressed','true');
  await checkout.getByRole('button',{name:'Подтвердить демо-заказ'}).click();
  await expect(page.getByRole('dialog',{name:'Демо-заказ принят'}).getByText(/Данные не отправлялись, деньги не списаны/)).toBeVisible();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.cart-button').click();
  await expect(cart(page).getByText('В корзине пока нет товаров.')).toBeVisible();
});
