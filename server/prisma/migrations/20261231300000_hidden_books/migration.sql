-- An edition's books hidden on New one at a time ("vizbig:5"), apart from
-- the single volumes hidden one at a time: a book and a volume with the same
-- number are different things to hide
ALTER TABLE "manga" ADD COLUMN "hidden_books" TEXT[] DEFAULT ARRAY[]::TEXT[];
