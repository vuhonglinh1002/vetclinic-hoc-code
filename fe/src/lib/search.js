const fold = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

/** Lọc tại chỗ: từ khóa có trong một trong các trường, không phân biệt hoa thường và dấu tiếng Việt. Từ khóa trống thì khớp tất cả. */
export const matchesText = (keyword, fields) => {
  const term = fold(keyword).trim();
  return !term || fields.some((field) => fold(field).includes(term));
};
