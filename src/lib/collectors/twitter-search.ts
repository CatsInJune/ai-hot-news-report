import { twitterLimiter } from "@/lib/rate-limiter";
import type { TweetWithMedia } from "./twitter-media";

export function twitterConfig() {
  const key = process.env.BLIPBIRD_API_KEY?.trim();
  if (key) return { base: "https://api.blipbird.com", key };
  const legacy = process.env.TWITTER_API_KEY?.trim();
  return legacy ? { base: "https://api.twitterapi.io", key: legacy } : null;
}

interface TweetAuthor {
  userName?: string;
  name?: string;
  followers?: number;
  isBlueVerified?: boolean;
}

export interface Tweet extends TweetWithMedia {
  id: string;
  url?: string;
  retweetCount?: number;
  replyCount?: number;
  likeCount?: number;
  viewCount?: number;
  createdAt?: string;
  author?: TweetAuthor;
}

export function fetchTweets(
  config: NonNullable<ReturnType<typeof twitterConfig>>,
  query: string,
  queryType: "Top" | "Latest"
): Promise<Tweet[]> {
  return twitterLimiter.schedule(async () => {
    const params = new URLSearchParams({ query, queryType });
    try {
      const res = await fetch(
        `${config.base}/twitter/tweet/advanced_search?${params}`,
        {
          headers: { "X-API-Key": config.key },
          signal: AbortSignal.timeout(15000),
          redirect: "error",
        }
      );
      if (!res.ok) {
        console.error(`[Twitter] API ${res.status} (${queryType})`);
        return [];
      }
      const data = await res.json();
      if (data?.status === "error" || !Array.isArray(data?.tweets)) {
        console.error(`[Twitter] 无效的搜索响应 (${queryType})`);
        return [];
      }
      return data.tweets.filter((t: Tweet | null) => t?.id && typeof t.text === "string");
    } catch {
      // 单个请求失败时保留另一组结果，不切换密钥或重试。
      console.error(`[Twitter] 搜索失败 (${queryType})`);
      return [];
    }
  });
}
