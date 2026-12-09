// All Deals' sales box (client/src/lib/salesBox.ts): featured sales first,
// then the server's order; past three, two show and the rest wait
import { salesBoxOf } from "../../../../client/src/lib/salesBox.js";

const sale = (id: number, featured = false) => ({ id, featured });
const ids = (sales: { id: number }[]) => sales.map((s) => s.id);

test("no sales: nothing first, nothing more", () => {
  expect(salesBoxOf([])).toEqual({ first: [], more: [] });
});

test.each([1, 2, 3])("%i sales all show", (count) => {
  const sales = Array.from({ length: count }, (_, i) => sale(i + 1));
  const box = salesBoxOf(sales);
  expect(ids(box.first)).toEqual(ids(sales));
  expect(box.more).toEqual([]);
});

test("four sales: the first two show, two wait, in the server's order", () => {
  const box = salesBoxOf([sale(1), sale(2), sale(3), sale(4)]);
  expect(ids(box.first)).toEqual([1, 2]);
  expect(ids(box.more)).toEqual([3, 4]);
});

test("featured ones go first, keeping their order", () => {
  const box = salesBoxOf([sale(1), sale(2), sale(3, true), sale(4, true)]);
  expect(ids(box.first)).toEqual([3, 4]);
  expect(ids(box.more)).toEqual([1, 2]);
});

test("one featured: it and the soonest to end of the rest", () => {
  const box = salesBoxOf([sale(1), sale(2), sale(3), sale(4, true)]);
  expect(ids(box.first)).toEqual([4, 1]);
  expect(ids(box.more)).toEqual([2, 3]);
});

test("three featured: two show, the third leads the rest", () => {
  const box = salesBoxOf([
    sale(1),
    sale(2, true),
    sale(3, true),
    sale(4, true),
  ]);
  expect(ids(box.first)).toEqual([2, 3]);
  expect(ids(box.more)).toEqual([4, 1]);
});

test("three or fewer still put featured first", () => {
  expect(ids(salesBoxOf([sale(1), sale(2, true)]).first)).toEqual([2, 1]);
});

test("a sale from an older server, with no featured mark, is in line", () => {
  const older: { id: number; featured?: boolean }[] = [
    { id: 1 },
    { id: 2 },
    { id: 3 },
    sale(4, true),
  ];
  const box = salesBoxOf(older);
  expect(ids(box.first)).toEqual([4, 1]);
});
