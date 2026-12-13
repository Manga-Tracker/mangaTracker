// A name asked for in any mix of capitals, and nothing else. The database
// answers "insensitive" with ILIKE, where % and _ stand for anything: without
// this, finding a friend called "%" found whoever came first
export const exactly = (name: string) => ({
  equals: name.replace(/[\\%_]/g, "\\$&"),
  mode: "insensitive" as const,
});
