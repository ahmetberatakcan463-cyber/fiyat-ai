const axios = require('axios');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
  'Referer': 'https://www.trendyol.com/',
  'Origin': 'https://www.trendyol.com',
};

async function searchTrendyol(query, limit = 8) {
  try {
    const url = `https://public.trendyol.com/discovery-web-searchgw-service/api/filter/search/v2?q=${encodeURIComponent(query)}&pi=1&culture=tr-TR&userGenderId=1&pId=0&scoringAlgorithmId=2&categoryRelevancyEnabled=false&isLegalRequirementConfirmed=false&searchStrategyType=DEFAULT&productStampType=TypeA&fixSlotProductAdsIncluded=true`;

    const res = await axios.get(url, { headers: HEADERS, timeout: 12000 });
    const products = res.data?.result?.products || [];

    return products.slice(0, limit).map(p => ({
      platform: 'Trendyol',
      platformEmoji: '🛍️',
      name: p.name || '',
      brand: p.brand?.name || '',
      price: p.price?.sellingPrice ?? p.price?.originalPrice ?? null,
      originalPrice: p.price?.originalPrice ?? null,
      currency: 'TL',
      url: `https://www.trendyol.com${p.url || ''}`,
      image: p.images?.[0] ? `https://cdn.dsmcdn.com${p.images[0]}` : null,
      rating: p.ratingScore?.averageRating ?? null,
      reviewCount: p.ratingScore?.totalCount ?? 0,
      discount: p.price?.discountedPrice ? Math.round(((p.price.originalPrice - p.price.sellingPrice) / p.price.originalPrice) * 100) : 0,
      isBestSeller: p.productGroupId ? true : false,
      freeShipping: p.hasFreeCargo ?? false,
    }));
  } catch (err) {
    console.error('[Trendyol] Hata:', err.message);
    return [];
  }
}

async function getBestSellersTrendyol(category = '', limit = 8) {
  try {
    const url = `https://public.trendyol.com/discovery-web-searchgw-service/api/filter/search/v2?q=${encodeURIComponent(category || 'en çok satan')}&pi=1&culture=tr-TR&userGenderId=1&sst=BEST_SELLER&productStampType=TypeA`;
    const res = await axios.get(url, { headers: HEADERS, timeout: 12000 });
    const products = res.data?.result?.products || [];

    return products.slice(0, limit).map(p => ({
      platform: 'Trendyol',
      platformEmoji: '🛍️',
      name: p.name || '',
      brand: p.brand?.name || '',
      price: p.price?.sellingPrice ?? p.price?.originalPrice ?? null,
      currency: 'TL',
      url: `https://www.trendyol.com${p.url || ''}`,
      rating: p.ratingScore?.averageRating ?? null,
      reviewCount: p.ratingScore?.totalCount ?? 0,
    }));
  } catch (err) {
    console.error('[Trendyol BestSeller] Hata:', err.message);
    return [];
  }
}

module.exports = { searchTrendyol, getBestSellersTrendyol };
