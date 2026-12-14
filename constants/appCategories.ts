/**
 * Deterministic 100%-offline app category classifier for Auto-Block by Category.
 * Mirrors FocusLockRuleEngine.detectAppCategory() in Kotlin so JS & native always agree.
 */
export type AppCategoryId = 'Social' | 'Video' | 'Games' | 'Shopping' | 'News';

export const APP_CATEGORIES: { id: AppCategoryId; label: string; hint: string }[] = [
  { id: 'Social', label: 'SOCIAL', hint: 'Instagram, X, Reddit, Threads' },
  { id: 'Video', label: 'VIDEO', hint: 'YouTube, TikTok, Netflix, Reels' },
  { id: 'Games', label: 'GAMES', hint: 'Clash, PUBG, Roblox, Minecraft' },
  { id: 'Shopping', label: 'SHOP', hint: 'Amazon, Flipkart, Myntra, eBay' },
  { id: 'News', label: 'NEWS', hint: 'Flipboard, Feedly, News apps' },
];

const CATEGORY_PATTERNS: Record<AppCategoryId, string[]> = {
  Social: [
    'instagram', 'facebook', 'katana', 'twitter', 'x.com', 'reddit', 'snapchat',
    'threads', 'pinterest', 'tumblr', 'linkedin', 'discord', 'telegram', 'bumble', 'tinder',
  ],
  Video: [
    'youtube', 'tiktok', 'musically', 'netflix', 'primevideo', 'hotstar', 'disney',
    'twitch', 'vimeo', 'dailymotion', 'hulu', 'jiocinema', 'zee5', 'sonyliv', 'mxplayer',
  ],
  Games: [
    'game', 'pubg', 'freefire', 'supercell', 'clash', 'roblox', 'minecraft', 'callofduty',
    'brawlstars', 'candycrush', 'genshin', 'valorant', 'bgmi', 'ludo', 'chess', 'epicgames',
  ],
  Shopping: [
    'amazon', 'flipkart', 'myntra', 'meesho', 'ajio', 'nykaa', 'ebay', 'shopify',
    'temu', 'shein', 'aliexpress', 'walmart', 'target', 'etsy', 'zara', 'hm.com',
  ],
  News: [
    'news', 'flipboard', 'feedly', 'inshorts', 'dailyhunt', 'nytimes', 'bbc', 'cnn',
    'reuters', 'theguardian', 'timesofindia', 'ndtv', 'substack', 'medium',
  ],
};

export function detectAppCategory(identifier: string, name = ''): AppCategoryId | null {
  const hay = `${identifier} ${name}`.toLowerCase();
  for (const cat of APP_CATEGORIES) {
    if (CATEGORY_PATTERNS[cat.id].some((k) => hay.includes(k))) {
      return cat.id;
    }
  }
  return null;
}
