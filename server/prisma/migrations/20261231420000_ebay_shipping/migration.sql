-- eBay's shipping beside each eBay price (the price stays the book's own):
-- 0 when free, null when eBay leaves it to checkout, and for every other
-- store. Deals, alerts and the cheapest copy go by price plus shipping.
-- Prices saved before this have none, so they count as unknown until eBay
-- looks again (every few days)
ALTER TABLE "price_samples" ADD COLUMN "shipping_cents" INTEGER;
ALTER TABLE "ca_price_samples" ADD COLUMN "shipping_cents" INTEGER;
