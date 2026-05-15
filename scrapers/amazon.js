const axios = require('axios');
const cheerio = require('cheerio');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Connection': 'keep-alive',
  'Referer': 'https://www.amazon.com.tr/',
};

async function searchAmazon(query, limit = 8) {
  try {
    const url = `https://www.amazon.com.tr/s?k=${encodeURIComponent(query)}&ref=nb_sb_noss`;
    const res = await axios.get(url, { headers: HEADERS, timeout: 12000, maxRedirects: 5 });
    const $ = cheerio.load(res.data);
    const products = [];

    $('[data-component-type="s-search-result"]').each((i, el) => {
      if (i >= limit) return false;
      const $el = $(el);

      const name = $el.find('h2 span, [class*="product-title"]').first().text().trim();
      const priceWhole = $el.find('.a-price-whole').first().text().replace(/[^\d]/g, '');
      const priceFrac = $el.find('.a-price-fraction').first().text().replace(/[^\d]/g, '');
      const price = priceWhole ? parseFloat(`${priceWhole}.${priceFrac || '00'}`) : null;
      const href = $el.find('h2 a').first().attr('href') || '';
      const url2 = href.startsWith('http') ? href : `https://www.amazon.com.tr${href}`;
      const image = $el.find('img.s-image').first().attr('src') || null;
      const ratingText = $el.find('.a-icon-star-small span, [class*="a-star"]').first().attr('aria-label') || '';
      const rating = parseFloat(ratingText.replace(',', '.')) || null;
      const reviewText = $el.find('[class*="a-size-base"][class*="s-underline"]').first().text().trim();
      const reviewCount = parseInt(reviewText.replace(/\./g, '').replace(/,/g, '')) || 0;
      const primeEl = $el.find('[class*="a-badge-prime"], [data-a-badge-type="prime"]');
      const freeShipping = primeEl.length > 0;

      if (name && price) {
        products.push({
          platform: 'Amazon',
          platformEmoji: '📦',
          name,
          brand: $el.find('[class*="a-color-base.puis-color-base"]').text().trim() || '',
          price,
          currency: 'TL',
          url: url2,
          image,
          rating,
          reviewCount,
          discount: 0,
          freeShipping,
        });
      }
    });

    return products;
  } catch (err) {
    console.error('[Amazon] Hata:', err.message);
    return [];
  }
}

module.exports = { searchAmazon };
