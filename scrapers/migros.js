const axios = require('axios');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'tr-TR,tr;q=0.9',
  'Referer': 'https://www.migros.com.tr/',
  'Origin': 'https://www.migros.com.tr',
};

async function searchMigros(query, limit = 6) {
  try {
    const url = `https://www.migros.com.tr/rest/products/search?q=${encodeURIComponent(query)}&sayfa=0&siralamaTipi=&siralamaTuru=&pageSize=24&isRedirect=true`;
    const res = await axios.get(url, { headers: HEADERS, timeout: 12000 });
    const products = res.data?.data?.products || res.data?.products || [];

    return products.slice(0, limit).map(p => ({
      platform: 'Migros',
      platformEmoji: '🟢',
      name: p.name || p.productName || '',
      brand: p.brand || '',
      price: p.shownPrice ?? p.salePrice ?? p.price ?? null,
      originalPrice: p.regularPrice || null,
      currency: 'TL',
      url: `https://www.migros.com.tr/${p.prettyName || p.slug || ''}`,
      image: p.images?.[0]?.url || p.image || null,
      rating: p.averageRating || null,
      reviewCount: p.totalRatingCount || 0,
      discount: 0,
      freeShipping: false,
    }));
  } catch (err) {
    console.error('[Migros] Hata:', err.message);
    return [];
  }
}

async function searchCarrefour(query, limit = 6) {
  try {
    const url = `https://www.carrefoursa.com/search?text=${encodeURIComponent(query)}&pageSize=24`;
    const res = await axios.get(url, {
      headers: { ...HEADERS, Referer: 'https://www.carrefoursa.com/' },
      timeout: 12000
    });
    const products = res.data?.products || res.data?.data || [];

    if (Array.isArray(products)) {
      return products.slice(0, limit).map(p => ({
        platform: 'CarrefourSA',
        platformEmoji: '🔵',
        name: p.name || '',
        brand: p.brand || '',
        price: p.price?.value ?? p.price ?? null,
        currency: 'TL',
        url: `https://www.carrefoursa.com${p.url || ''}`,
        image: p.images?.[0] || p.image || null,
        rating: p.averageRating || null,
        reviewCount: p.numberOfReviews || 0,
        discount: 0,
        freeShipping: false,
      }));
    }
    return [];
  } catch (err) {
    console.error('[CarrefourSA] Hata:', err.message);
    return [];
  }
}

module.exports = { searchMigros, searchCarrefour };
