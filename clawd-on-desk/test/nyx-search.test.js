const { test } = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('../src/nyx-index');

test('finds cited evidence after a long introduction and rejects unsupported questions', () => {
  const index = build('Introduction. '.repeat(2300) + '\n# Travel\nThe mileage reimbursement is 42 cents.\n# Meals\nLunch limit: $20.', 'file');
  assert.match(index.answer('What is the mileage reimbursement?'), /42 cents.*\nTravel · line 3/);
  assert.match(index.answer('What is the lunch limit?'), /\$20.*\nMeals · line 5/);
  assert.match(index.answer('What is the lunch venue?'), /couldn’t verify/);
  const book = build('[Page 1]\nTitle\n[Page 2]\nApproval date: June 7', 'file');
  assert.match(book.answer('Approval date?'), /June 7.*\n\[Page 2\]/);
});

test('OCR answers quote the matching Windows snip line and flag missing details', () => {
  const image = build('Build report\nStatus: Complete\nDuration: 42 seconds', 'snip');
  assert.equal(image.answer('What is the duration?'), '“Duration: 42 seconds”\nScreenshot · line 3');
  assert.match(image.answer('What is the build cost?'), /couldn’t verify/);
});
