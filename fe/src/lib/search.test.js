import { matchesText } from './search';

test('khớp không phân biệt dấu, hoa thường; từ khóa trống khớp tất cả', () => {
  expect(matchesText('', ['Milo'])).toBe(true);
  expect(matchesText('hoang', ['Milo', 'Hoàng Thị Lan'])).toBe(true);
  expect(matchesText('ĐỨC', ['Nguyễn đức'])).toBe(true);
  expect(matchesText('0912', [null, '0912000008'])).toBe(true);
  expect(matchesText('lu', ['Milo', undefined])).toBe(false);
});
