/**
 * CLIENT-SESSION-42: text folded for a client-side name search: lower case, accents removed (so "tran" finds "Trần") and the Vietnamese
 * "đ" read as "d". Both the query and the name go through it.
 */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}
