// Going over Open Library's limit can get the whole server blocked
import { jest } from "@jest/globals";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.EMAIL_FOR_OPEN_LIB;
});

// a fake Open Library that notes when each request starts and finishes
function fakeOpenLibrary(replyMs = 20) {
  const seen = { maxAtOnce: 0, starts: [] as number[], agents: [] as string[] };
  let atOnce = 0;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    atOnce++;
    seen.maxAtOnce = Math.max(seen.maxAtOnce, atOnce);
    seen.starts.push(Date.now());
    seen.agents.push((init.headers as Record<string, string>)["User-Agent"]!);
    await new Promise((r) => setTimeout(r, replyMs));
    atOnce--;
    return new Response(JSON.stringify({ ok: true }));
  }) as typeof fetch;
  return seen;
}

async function load(env: Record<string, string> = {}) {
  jest.resetModules();
  Object.assign(process.env, env);
  return import("../../prices/sources/openLibrary.js");
}

test("with an email: under 3 a second, and it's sent", async () => {
  const { openLibraryFetch } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const seen = fakeOpenLibrary();
  const answers = await Promise.all(
    ["a", "b", "c", "d"].map((u) =>
      openLibraryFetch(`https://x.test/${u}`, 1000),
    ),
  );
  seen.starts.slice(1).forEach((start, i) => {
    expect(start - seen.starts[i]!).toBeGreaterThanOrEqual(340);
  });
  expect(seen.agents[0]).toBe("MangaTracker/1.0 (me@example.org)");
  await expect(answers[0]!.json()).resolves.toEqual({ ok: true });
});

test("without one: slows to under 1 a second and sends no email", async () => {
  const { openLibraryFetch } = await load();
  const seen = fakeOpenLibrary();
  await Promise.all(
    ["a", "b"].map((u) => openLibraryFetch(`https://x.test/${u}`, 1000)),
  );
  expect(seen.starts[1]! - seen.starts[0]!).toBeGreaterThanOrEqual(1040);
  expect(seen.agents[0]).not.toContain("@");
});

test("one failure doesn't stop the requests behind it", async () => {
  const { openLibraryFetch } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const seen = fakeOpenLibrary();
  const works = globalThis.fetch;
  let first = true;
  globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
    if (first) {
      first = false;
      return Promise.reject(new Error("refused"));
    }
    return works(...args);
  }) as typeof fetch;
  const failed = openLibraryFetch("https://x.test/a", 1000);
  const next = openLibraryFetch("https://x.test/b", 1000);
  await expect(failed).rejects.toThrow("refused");
  await expect(next.then((r) => r.ok)).resolves.toBe(true);
  expect(seen.starts).toHaveLength(1);
});

test("the timeout starts at its turn, not while waiting in line", async () => {
  const { openLibraryFetch } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  fakeOpenLibrary(150);
  // the second waits about 350ms in line, longer than its own 300ms timeout
  let aborted = false;
  const works = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const res = await works(url, init);
    aborted ||= Boolean(init.signal?.aborted);
    return res;
  }) as typeof fetch;
  await Promise.all([
    openLibraryFetch("https://x.test/a", 300),
    openLibraryFetch("https://x.test/b", 300),
  ]);
  expect(aborted).toBe(false);
});

// a fake Open Library that answers only when told to, for filling the line
function heldOpenLibrary() {
  const held: { url: string; reply: () => void }[] = [];
  let atOnce = 0;
  const seen = { maxAtOnce: 0, order: [] as string[] };
  globalThis.fetch = ((url: string) => {
    atOnce++;
    seen.maxAtOnce = Math.max(seen.maxAtOnce, atOnce);
    seen.order.push(url);
    return new Promise<Response>((done) =>
      held.push({
        url,
        reply: () => {
          atOnce--;
          done(new Response("{}"));
        },
      }),
    );
  }) as typeof fetch;
  // answers the oldest request still out, and lets the line move
  const replyOne = async () => {
    held.shift()!.reply();
    await new Promise((r) => setTimeout(r, 400));
  };
  return { seen, replyOne, held };
}

test("a slow answer doesn't hold up the line: 3 are out at once, never more", async () => {
  const { openLibraryFetch } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const { seen, replyOne } = heldOpenLibrary();
  const asked = ["a", "b", "c", "d", "e"].map((u) =>
    openLibraryFetch(`https://x.test/${u}`, 5000),
  );
  await new Promise((r) => setTimeout(r, 1000));
  expect(seen.order).toHaveLength(3);
  expect(seen.maxAtOnce).toBe(3);
  for (let i = 0; i < 5; i++) await replyOne();
  await Promise.all(asked);
  expect(seen.maxAtOnce).toBe(3);
});

test("a person's request goes before a shelf's, and a shelf's before a job's", async () => {
  const { openLibraryFetch, asShelfCheck } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const { asBackground } = await import("../../prices/callLog.js");
  const { seen, replyOne } = heldOpenLibrary();
  // three out, so the rest wait in line
  const first = ["1", "2", "3"].map((u) =>
    openLibraryFetch(`https://x.test/${u}`, 5000),
  );
  await new Promise((r) => setTimeout(r, 900));
  const job = asBackground(() => openLibraryFetch("https://x.test/job", 5000));
  const shelf = asShelfCheck(() =>
    openLibraryFetch("https://x.test/shelf", 5000),
  );
  const person = openLibraryFetch("https://x.test/person", 5000);
  for (let i = 0; i < 6; i++) await replyOne();
  await Promise.all([...first, job, shelf, person]);
  expect(seen.order.slice(3)).toEqual([
    "https://x.test/person",
    "https://x.test/shelf",
    "https://x.test/job",
  ]);
});

test("after 30 seconds in line a person's request is turned away, a job's still goes", async () => {
  const { openLibraryFetch } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const { asBackground } = await import("../../prices/callLog.js");
  const { seen, replyOne } = heldOpenLibrary();
  const first = ["1", "2", "3"].map((u) =>
    openLibraryFetch(`https://x.test/${u}`, 5000),
  );
  await new Promise((r) => setTimeout(r, 900));
  const person = openLibraryFetch("https://x.test/person", 5000);
  const job = asBackground(() => openLibraryFetch("https://x.test/job", 5000));
  // half a minute goes by with all three still out
  const realNow = Date.now;
  Date.now = () => realNow() + 31_000;
  try {
    await replyOne();
    await expect(person).rejects.toThrow("Open Library requests are backed up");
    await replyOne();
    await replyOne();
    await replyOne();
    await expect(job.then((r) => r.ok)).resolves.toBe(true);
  } finally {
    Date.now = realNow;
  }
  await Promise.all(first);
  expect(seen.order).toContain("https://x.test/job");
  expect(seen.order).not.toContain("https://x.test/person");
});

test("a job's request behind a steady run of people's is still turned away in time", async () => {
  const { openLibraryFetch } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const { asBackground } = await import("../../prices/callLog.js");
  const { seen, replyOne } = heldOpenLibrary();
  // what became of a request: sent, or turned away
  const outcome = (asked: Promise<Response>) =>
    asked.then(
      () => "sent",
      (e: Error) => e.message,
    );
  const first = ["1", "2", "3"].map((u) =>
    outcome(openLibraryFetch(`https://x.test/${u}`, 5000)),
  );
  await new Promise((r) => setTimeout(r, 900));
  const job = outcome(
    asBackground(() => openLibraryFetch("https://x.test/job", 5000)),
  );
  // six minutes on, with all three still out, a person asks: the job has
  // waited past its five minutes, though a person is ahead of it in line
  const realNow = Date.now;
  Date.now = () => realNow() + 6 * 60_000;
  try {
    const person = outcome(openLibraryFetch("https://x.test/person", 5000));
    expect(await job).toBe("Open Library requests are backed up");
    for (let i = 0; i < 4; i++) await replyOne();
    expect(await person).toBe("sent");
  } finally {
    Date.now = realNow;
  }
  await Promise.all(first);
  expect(seen.order).not.toContain("https://x.test/job");
});

test("a request a job is waiting on moves up when a person needs it too", async () => {
  const { openLibraryFetch, moveUpWaiting } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const { asBackground } = await import("../../prices/callLog.js");
  const { seen, replyOne } = heldOpenLibrary();
  const first = ["1", "2", "3"].map((u) =>
    openLibraryFetch(`https://x.test/${u}`, 5000),
  );
  await new Promise((r) => setTimeout(r, 900));
  // a job's request, then another job's, waiting behind the three out
  const shared = asBackground(() =>
    openLibraryFetch("https://x.test/editions", 5000),
  );
  const other = asBackground(() =>
    openLibraryFetch("https://x.test/other", 5000),
  );
  const shelf = (await import("../../prices/sources/openLibrary.js"))
    .asShelfCheck;
  const shelfAsk = shelf(() => openLibraryFetch("https://x.test/shelf", 5000));
  // a person now needs the job's shared answer: it goes before the shelf's
  // and the other job's
  moveUpWaiting("https://x.test/editions");
  for (let i = 0; i < 6; i++) await replyOne();
  await Promise.all([...first, shared, other, shelfAsk]);
  expect(seen.order.slice(3)).toEqual([
    "https://x.test/editions",
    "https://x.test/shelf",
    "https://x.test/other",
  ]);
});

test("moved up, a job's request still gets the job's wait", async () => {
  const { openLibraryFetch, moveUpWaiting } = await load({
    EMAIL_FOR_OPEN_LIB: "me@example.org",
  });
  const { asBackground } = await import("../../prices/callLog.js");
  const { replyOne } = heldOpenLibrary();
  const outcome = (asked: Promise<Response>) =>
    asked.then(
      () => "sent",
      (e: Error) => e.message,
    );
  const first = ["1", "2", "3"].map((u) =>
    outcome(openLibraryFetch(`https://x.test/${u}`, 5000)),
  );
  await new Promise((r) => setTimeout(r, 900));
  const shared = outcome(
    asBackground(() => openLibraryFetch("https://x.test/editions", 5000)),
  );
  moveUpWaiting("https://x.test/editions");
  // 31 seconds on, past a person's wait but well inside a job's
  const realNow = Date.now;
  Date.now = () => realNow() + 31_000;
  try {
    for (let i = 0; i < 4; i++) await replyOne();
    expect(await shared).toBe("sent");
  } finally {
    Date.now = realNow;
  }
  await Promise.all(first);
});
