const axios = require('axios');
const cheerio = require('cheerio');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Connection': 'keep-alive',
  'Referer': 'https://www.hepsiburada.com/',
  'Cache-Control': 'no-cache',
};

async function searchHepsiburada(query, limit = 8) {
  try {
    // Hepsiburada search API (JSON endpoint)
    const url = `https://www.hepsiburada.com/ara?q=${encodeURIComponent(query)}&siralama=3`;
    const res = await axios.get(url, { headers: HEADERS, timeout: 12000, maxRedirects: 5 });
    const $ = cheerio.load(res.data);
    const products = [];

    $('[data-test-id="product-card-wrapper"], li[class*="productListContent"]').each((i, el) => {
      if (i >= limit) return false;
      const $el = $(el);

      const name = $el.find('[data-test-id="product-card-name"], [class*="title"]').first().text().trim();
      const priceText = $el.find('[data-test-id="product-card-price"], [class*="price"]').first().text().trim();
      const price = parseFloat(priceText.replace(/[^\d,]/g, '').replace(',', '.')) || null;
      const href = $el.find('a').first().attr('href') || '';
      const url2 = href.startsWith('http') ? href : `https://www.hepsiburada.com${href}`;
      const image = $el.find('img').first().attr('src') || $el.find('img').first().attr('data-src') || null;
      const ratingText = $el.find('[class*="rating"], [class*="star"]').first().text().trim();
      const rating = parseFloat(ratingText) || null;

      if (name && price) {
        products.push({
          platform: 'Hepsiburada',
          platformEmoji: '🔴',
          name,
          brand: '',
          price,
          currency: 'TL',
          url: url2,
          image,
          rating,
          reviewCount: 0,
          discount: 0,
          freeShipping: $el.text().includes('Ücretsiz Kargo') || $el.text().includes('ücretsiz kargo'),
        });
      }
    });

    return products;
  } catch (err) {
    console.error('[Hepsiburada] Hata:', err.message);
    return [];
  }
}

module.exports = { searchHepsiburada };
