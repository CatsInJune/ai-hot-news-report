import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { collectTwitter } from "./twitter";
import { collectTwitterTimeline } from "./twitter-timeline";

vi.mock("@/lib/rate-limiter", () => ({
  twitterLimiter: { schedule: (fn: () => Promise<unknown>) => fn() },
}));

const request = vi.fn<typeof fetch>();
const tweet = { id: "42", text: "News", likeCount: 24, author: { userName: "ai" } };

beforeEach(() => {
  vi.stubEnv("TWITTER_API_KEY", "");
  vi.stubEnv("BLIPBIRD_API_KEY", "");
  vi.stubGlobal("fetch", request.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps both keyword searches and the subscription on the selected host", async () => {
  vi.stubEnv("BLIPBIRD_API_KEY", "new");
  vi.stubEnv("TWITTER_API_KEY", "old");
  request.mockImplementation(async () =>
    Response.json({ tweets: [null, tweet], has_next_page: true, next_cursor: "more" })
  );

  expect(await collectTwitter("AI & ML")).toMatchObject([{ title: "News", likes: 24 }]);
  expect(await collectTwitterTimeline("ai")).toMatchObject([{ subscribed: true }]);
  const queries = request.mock.calls.map(([input, init]) => {
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://api.blipbird.com/twitter/tweet/advanced_search");
    expect(init?.headers).toEqual({ "X-API-Key": "new" });
    expect(init?.redirect).toBe("error");
    return [url.searchParams.get("query"), url.searchParams.get("queryType")];
  });
  expect(queries).toEqual([
    ['"AI & ML" -filter:replies -filter:retweets', "Top"],
    ['"AI & ML" -filter:replies -filter:retweets', "Latest"],
    ["from:ai -filter:replies -filter:retweets", "Latest"],
  ]);
});

it("skips missing keys and confines the old key to the old host", async () => {
  expect(await collectTwitter("AI")).toEqual([]);
  expect(await collectTwitterTimeline("ai")).toEqual([]);
  expect(request).not.toHaveBeenCalled();
  vi.stubEnv("TWITTER_API_KEY", "old");
  request.mockResolvedValueOnce(new Response(null, { status: 410 }));
  expect(await collectTwitterTimeline("ai")).toEqual([]);
  expect(request).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/api\.twitterapi\.io\//),
    expect.objectContaining({ headers: { "X-API-Key": "old" } }));
});

it("keeps a successful page and never retries with another key", async () => {
  vi.stubEnv("BLIPBIRD_API_KEY", "new");
  vi.stubEnv("TWITTER_API_KEY", "old");
  request.mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(Response.json({ tweets: [tweet] }))
    .mockResolvedValueOnce(Response.json({ status: "error", tweets: [tweet] }));
  expect(await collectTwitter("AI")).toHaveLength(1);
  expect(await collectTwitterTimeline("ai")).toEqual([]);
  expect(request).toHaveBeenCalledTimes(3);
});
