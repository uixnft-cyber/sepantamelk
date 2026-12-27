import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_ADDRESS, OFFICE_CONTACTS, normalizeBrand } from '../src/data/office';
import { answerInquiry } from '../src/utils/assistant';
import { getTelegramUrl } from '../src/utils/messaging';
import { CATEGORY_LABELS, PROPERTY_TYPES_BY_CATEGORY, type PropertyItem } from '../src/types';

test('office contacts and localized brand retain exact data', () => {
  assert.equal(OFFICE_CONTACTS[0].phone, '+989134605450');
  assert.equal(OFFICE_CONTACTS[1].phone, '+989139760156');
  assert.match(OFFICE_ADDRESS, /گلنار \(۳۹\)/);
  assert.equal(normalizeBrand('دپارتمان املاک سپنتا'), 'دپارتمان املاک سپنتا');
  assert.equal(normalizeBrand('درباره املاک سپنتا'), 'درباره دپارتمان املاک سپنتا');
});
test('partnership preserves land key and historic types', () => {
  assert.equal(CATEGORY_LABELS.land, 'مشارکت و ساخت');
  assert.ok(PROPERTY_TYPES_BY_CATEGORY.land.includes('زمین مسکونی'));
  assert.ok(PROPERTY_TYPES_BY_CATEGORY.land.includes('مشارکت در ساخت'));
});
test('telegram phone links use international format', () => {
  assert.equal(getTelegramUrl('09134605450'), 'https://t.me/+989134605450');
});
test('assistant responds from actual data and never invents listings', () => {
  const listing = { id: 'one', title: 'آپارتمان وحید', category: 'sale', city: 'اصفهان', neighborhood: 'وحید', propertyType: 'آپارتمان', code: '123', status: 'approved' } as PropertyItem;
  assert.equal(answerInquiry('آدرس دفتر', [], '03131301095').text, OFFICE_ADDRESS);
  assert.equal(answerInquiry('مشارکت در ساخت', [], '03131301095').path, '/partnership');
  assert.equal(answerInquiry('خرید وحید', [listing], '03131301095').links?.[0].path, '/property/one');
  assert.equal(answerInquiry('کد ۱۲۳', [listing], '03131301095').links?.[0].path, '/property/one');
  assert.equal(answerInquiry('خرید شیراز', [listing], '03131301095').links, undefined);
});
