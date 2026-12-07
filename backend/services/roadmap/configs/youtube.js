import dotenv from "dotenv"
dotenv.config()
import axios from "axios"

const SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
const VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
const REQUEST_TIMEOUT_MS = 10000

const MIN_LONG_SECONDS = 20 * 60 // 20 minutes
const MAX_PREFERRED_SECONDS = 90 * 60 // 90 minutes
const MIN_FALLBACK_SECONDS = 10 * 60 // 10 minutes
const MIN_SHORT_SECONDS = 5 * 60 // 5 minutes

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "of", "in", "on", "to", "for", "with",
  "by", "from", "using", "into", "overview", "introduction", "intro",
  "basics", "fundamentals", "part", "module", "lesson", "chapter",
])

const ADVANCED_TOPIC_PATTERNS = [
  "advanced", "system design", "architecture", "distributed", "microservices",
  "kubernetes", "compiler", "machine learning", "deep learning", "neural",
  "algorithms", "data structures", "operating system", "internals",
  "networking", "security", "devops", "full stack", "fullstack",
]

const EDUCATIONAL_KEYWORDS = [
  "tutorial", "course", "full course", "crash course", "explained",
  "guide", "deep dive", "bootcamp", "workshop", "fundamentals",
  "from scratch", "complete", "walkthrough", "masterclass",
]

const NEGATIVE_KEYWORDS = [
  "#shorts", "shorts", "reaction", "podcast", "vlog", "meme", "trailer",
]

/**
 * Parse an ISO 8601 YouTube duration (e.g. "PT1H23M45S") into total seconds.
 * Returns null if missing or invalid.
 */
export const parseIsoDuration = (isoDuration) => {
  if (!isoDuration || typeof isoDuration !== "string") return null
  const match = isoDuration.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/
  )
  if (!match) return null

  const [, days, hours, minutes, seconds] = match
  if (days === undefined && hours === undefined && minutes === undefined && seconds === undefined) {
    return null
  }

  return (
    (parseInt(days || "0", 10) * 86400) +
    (parseInt(hours || "0", 10) * 3600) +
    (parseInt(minutes || "0", 10) * 60) +
    parseInt(seconds || "0", 10)
  )
}

const extractTopicKeywords = (topic) => {
  const rawTokens = topic
    .toLowerCase()
    .split(/[\s,:;()[\]{}&|!?'"/\\-]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean)

  const meaningful = rawTokens.filter((t) => !STOP_WORDS.has(t))
  return Array.from(new Set(meaningful.length > 0 ? meaningful : rawTokens))
}

const textContainsToken = (text, token) => {
  if (!text || !token) return false
  if (token.length <= 2 || /[+#.]/.test(token)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(text)
  }
  return text.includes(token)
}

const isAdvancedTopic = (topicLower) =>
  ADVANCED_TOPIC_PATTERNS.some((pattern) => topicLower.includes(pattern))

const isQuotaOrAuthError = (error) => {
  const status = error?.response?.status
  if (status === 429) return true
  if (status === 403) {
    const reason = error?.response?.data?.error?.errors?.[0]?.reason
    return reason === "quotaExceeded" || reason === "dailyLimitExceeded" || reason === "keyInvalid"
  }
  return false
}

/**
 * Score a candidate video primarily by topic relevance, then educational quality & duration,
 * and finally popularity.
 */
export const scoreVideo = (video, topic) => {
  const topicLower = topic.toLowerCase().trim()
  const keywords = extractTopicKeywords(topic)
  const titleLower = (video.title || "").toLowerCase()
  const descLower = (video.description || "").toLowerCase()

  const titleMatches = keywords.filter((kw) => textContainsToken(titleLower, kw)).length
  const descMatches = keywords.filter((kw) => textContainsToken(descLower, kw)).length

  const titleCoverage = keywords.length > 0 ? titleMatches / keywords.length : 0
  const descCoverage = keywords.length > 0 ? descMatches / keywords.length : 0
  const exactPhraseBonus = topicLower && titleLower.includes(topicLower) ? 20 : 0

  const relevanceScore = (titleCoverage * 65) + (descCoverage * 15) + exactPhraseBonus

  // Educational quality signals
  let qualityScore = 0
  for (const kw of EDUCATIONAL_KEYWORDS) {
    if (titleLower.includes(kw)) {
      qualityScore += 4
    }
  }
  qualityScore = Math.min(qualityScore, 16)

  for (const neg of NEGATIVE_KEYWORDS) {
    if (titleLower.includes(neg)) {
      qualityScore -= 15
    }
  }

  // Duration fit score
  const duration = video.durationSeconds
  const advanced = isAdvancedTopic(topicLower)
  let durationScore = 0

  if (duration !== null) {
    if (duration >= MIN_LONG_SECONDS && duration <= MAX_PREFERRED_SECONDS) {
      durationScore = 25
    } else if (duration > MAX_PREFERRED_SECONDS) {
      if (advanced) {
        durationScore = duration <= 4 * 3600 ? 23 : 16
      } else {
        durationScore = duration <= 3 * 3600 ? 18 : 10
      }
    } else if (duration >= MIN_FALLBACK_SECONDS) {
      durationScore = 5
    } else if (duration >= MIN_SHORT_SECONDS) {
      durationScore = -10
    } else {
      durationScore = -25
    }
  }

  // Popularity tie-breaker (bounded log scale so viral off-topic videos don't dominate)
  const views = Math.max(0, Number(video.viewCount) || 0)
  const popularityScore = views > 0 ? Math.min(8, Math.log10(views + 1)) : 0

  return {
    titleMatches,
    relevanceScore,
    totalScore: relevanceScore + qualityScore + durationScore + popularityScore,
  }
}

export const selectBestVideo = (candidates, topic, minDurationSeconds = 0) => {
  const eligible = candidates
    .filter((v) => {
      if (v.liveBroadcastContent === "live" || v.liveBroadcastContent === "upcoming") {
        return false
      }
      if (v.durationSeconds === 0) return false
      if (minDurationSeconds > 0 && (v.durationSeconds === null || v.durationSeconds < minDurationSeconds)) {
        return false
      }
      return true
    })
    .map((v) => ({
      video: v,
      ...scoreVideo(v, topic),
    }))
    .filter((entry) => entry.titleMatches > 0)
    .sort((a, b) => b.totalScore - a.totalScore)

  return eligible.length > 0 ? eligible[0].video : null
}

const fetchSearchCandidates = async (query, apiKey, videoDuration) => {
  const params = {
    key: apiKey,
    part: "snippet",
    q: query,
    maxResults: 10,
    type: "video",
  }
  if (videoDuration) {
    params.videoDuration = videoDuration
  }

  const { data } = await axios.get(SEARCH_URL, {
    params,
    timeout: REQUEST_TIMEOUT_MS,
  })

  if (!Array.isArray(data?.items)) return []

  return data.items
    .filter((item) => item?.id?.videoId && item?.snippet)
    .map((item) => ({
      videoId: item.id.videoId,
      title: item.snippet.title || "",
      channel: item.snippet.channelTitle || "",
      description: item.snippet.description || "",
      liveBroadcastContent: item.snippet.liveBroadcastContent || "none",
      durationSeconds: null,
      viewCount: 0,
    }))
}

const enrichWithVideoDetails = async (candidates, apiKey) => {
  const ids = candidates.map((c) => c.videoId).filter(Boolean)
  if (ids.length === 0) return candidates

  try {
    const { data } = await axios.get(VIDEOS_URL, {
      params: {
        key: apiKey,
        part: "contentDetails,snippet,statistics",
        id: ids.join(","),
      },
      timeout: REQUEST_TIMEOUT_MS,
    })

    const detailsMap = new Map()
    if (Array.isArray(data?.items)) {
      for (const item of data.items) {
        detailsMap.set(item.id, item)
      }
    }

    return candidates.map((candidate) => {
      const details = detailsMap.get(candidate.videoId)
      if (!details) return candidate

      return {
        ...candidate,
        title: details.snippet?.title || candidate.title,
        channel: details.snippet?.channelTitle || candidate.channel,
        description: details.snippet?.description || candidate.description,
        liveBroadcastContent: details.snippet?.liveBroadcastContent || candidate.liveBroadcastContent,
        durationSeconds: parseIsoDuration(details.contentDetails?.duration),
        viewCount: Number(details.statistics?.viewCount || 0),
      }
    })
  } catch (error) {
    console.warn("YouTube videos.list enrichment failed:", error?.message || error)
    return candidates
  }
}

const toResult = (video) => ({
  title: video.title,
  channel: video.channel,
  url: `https://www.youtube.com/watch?v=${video.videoId}`,
})

const searchVideo = async (topic) => {
  try {
    if (!topic || typeof topic !== "string" || !topic.trim()) {
      return null
    }

    const apiKey = process.env.YOUTUBE_API_KEY
    if (!apiKey) {
      console.warn("YOUTUBE_API_KEY is not configured")
      return null
    }

    const query = `${topic.trim()} tutorial`

    // Primary search: use videoDuration=long (>20 min) to prioritize comprehensive tutorials
    const longSearchResults = await fetchSearchCandidates(query, apiKey, "long")
    const longCandidates = await enrichWithVideoDetails(longSearchResults, apiKey)

    const bestLong = selectBestVideo(longCandidates, topic, MIN_LONG_SECONDS)
    if (bestLong) {
      return toResult(bestLong)
    }

    // Fallback search: fetch general duration results only if no relevant >=20 min video was found
    const fallbackSearchResults = await fetchSearchCandidates(query, apiKey)
    const seenIds = new Set(longCandidates.map((c) => c.videoId))
    const newCandidates = fallbackSearchResults.filter((c) => !seenIds.has(c.videoId))
    const enrichedNew = await enrichWithVideoDetails(newCandidates, apiKey)
    const allCandidates = [...longCandidates, ...enrichedNew]

    // Prefer >= 20m (in case any slipped through), then >= 10m, >= 5m, then any relevant video
    const bestFallback =
      selectBestVideo(allCandidates, topic, MIN_LONG_SECONDS) ||
      selectBestVideo(allCandidates, topic, MIN_FALLBACK_SECONDS) ||
      selectBestVideo(allCandidates, topic, MIN_SHORT_SECONDS) ||
      selectBestVideo(allCandidates, topic, 0)

    if (bestFallback) {
      return toResult(bestFallback)
    }

    return null
  } catch (error) {
    if (isQuotaOrAuthError(error)) {
      console.warn("YouTube API quota or authentication limit reached:", error?.response?.data?.error?.message || error.message)
      return null
    }
    console.log(error?.message || error)
    return null
  }
}

export default searchVideo