/**
 * Return one page of items. Pages are numbered from 1.
 * @returns {{ items: any[], page: number, totalPages: number, hasNext: boolean }}
 */
export function paginate(items, page, pageSize) {
  const start = (page - 1) * pageSize;
  const totalPages = Math.ceil(items.length / pageSize);
  return {
    items: items.slice(start, start + pageSize),
    page,
    totalPages,
    hasNext: page < totalPages,
  };
}
