const { searchTrendyol, getBestSellersTrendyol } = require('./trendyol');
const { searchHepsiburada } = require('./hepsiburada');
const { searchAmazon } = require('./amazon');
const { searchN11 } = require('./n11');
const { searchA101, searchBIM } = require('./a101');
const { searchMigros, searchCarrefour } = require('./migros');

// Tüm platformlarda paralel arama
async function searchAll(query, platforms = null, limit = 5) {
  const allPlatforms = {
    trendyol: () => searchTrendyol(query, limit),
    hepsiburada: () => searchHepsiburada(query, limit),
    amazon: () => searchAmazon(query, limit),
    n11: () => searchN11(query, limit),
    a101: () => searchA101(query, limit),
    bim: () => searchBIM(query, limit),
    migros: () => searchMigros(query, limit),
    carrefour: () => searchCarrefour(query, limit),
  };

  const selected = platforms
    ? Object.fromEntries(Object.entries(allPlatforms).filter(([k]) => platforms.includes(k)))
    : allPlatforms;

  const results = await Promise.allSettled(Object.values(selected).map(fn => fn()));

  const allProducts = [];
  results.forEach(r => {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      allProducts.push(...r.value);
    }
  });

  return allProducts;
}

// En ucuzu bul
function findCheapest(products) {
  if (!products.length) return null;
  return products
    .filter(p => p.price && p.price > 0)
    .sort((a, b) => a.price - b.price)[0];
}

// Platform bazında en ucuz
function cheapestByPlatform(products) {
  const byPlatform = {};
  products.forEach(p => {
    if (!p.price || p.price <= 0) return;
    if (!byPlatform[p.platform] || p.price < byPlatform[p.platform].price) {
      byPlatform[p.platform] = p;
    }
  });
  return Object.values(byPlatform).sort((a, b) => a.price - b.price);
}

// En çok satan ürünler
async function getBestSellers(category = '') {
  const results = await Promise.allSettled([
    getBestSellersTrendyol(category, 6),
    searchTrendyol(category ? `${category} çok satan` : 'en çok satan ürünler', 4),
  ]);
  const allProducts = [];
  results.forEach(r => {
    if (r.status === 'fulfilled') allProducts.push(...r.value);
  });
  return allProducts;
}

// Ürün listesini formatla
function formatProductList(products, maxPerPlatform = 3) {
  if (!products.length) return 'Ürün bulunamadı.';

  // Platform bazında grupla
  const byPlatform = {};
  products.forEach(p => {
    if (!byPlatform[p.platform]) byPlatform[p.platform] = [];
    if (byPlatform[p.platform].length < maxPerPlatform) {
      byPlatform[p.platform].push(p);
    }
  });

  let result = [];
  Object.entries(byPlatform).forEach(([platform, items]) => {
    items.forEach(p => {
      result.push({
        platform: p.platform,
        emoji: p.platformEmoji || '🛒',
        name: p.name,
        price: p.price,
        currency: p.currency || 'TL',
        url: p.url,
        rating: p.rating,
        reviewCount: p.reviewCount,
        freeShipping: p.freeShipping,
        discount: p.discount,
      });
    });
  });

  return result;
}

module.exports = { searchAll, findCheapest, cheapestByPlatform, getBestSellers, formatProductList };
