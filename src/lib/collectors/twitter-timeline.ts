import type { RawTopic } from "@/types";
import { buildTweetRawContent, cleanTweetText } from "./twitter-media";
import { fetchTweets, twitterConfig } from "./twitter-search";

/** 用 from: 限定账号，沿用关键词采集的搜索接口和限速器。 */
export async function collectTwitterTimeline(handle: string): Promise<RawTopic[]> {
  const config = twitterConfig();
  if (!config) return [];

  try {
    const query = `from:${handle} -filter:replies -filter:retweets`;
    const tweets = await fetchTweets(config, query, "Latest");

    return tweets
      .slice(0, 20)
      .map((t) => {
        // 剥掉指向媒体的 t.co 短链，title/summary/rawContent 都用清洗后的文本
        const cleanText = cleanTweetText(t);
        return {
          title: cleanText.slice(0, 120),
          summary: cleanText,
          // 推文全文 + 媒体一起作为原文
          rawContent: buildTweetRawContent(t),
          url: t.url ?? `https://twitter.com/${handle}/status/${t.id}`,
          source: "twitter" as const,
          author: t.author?.name ?? handle,
          authorVerified: t.author?.isBlueVerified,
          authorFollowers: t.author?.followers,
          publishedAt: t.createdAt ? new Date(t.createdAt) : new Date(),
          likes: t.likeCount ?? 0,
          reposts: t.retweetCount ?? 0,
          comments: t.replyCount ?? 0,
          views: t.viewCount ?? 0,
          subscribed: true,
        };
      })
      .filter((t) => t.title);
  } catch (err) {
    console.error("[TwitterTimeline] 采集失败:", err instanceof Error ? err.message : err);
    return [];
  }
}
