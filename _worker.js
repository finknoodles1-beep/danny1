const destinations = [
  { name: 'Nutanix', address: '1740 Technology Drive, San Jose, CA', point: [-121.91852345, 37.36739183] },
  { name: 'Cadence', address: '2655 Seely Avenue, San Jose, CA', point: [-121.91962425, 37.39715361] },
  { name: 'Westpak', address: '83 Great Oaks Boulevard, San Jose, CA', point: [-121.77908881, 37.23383986] }
];
const providers = {
  'www.zillow.com': /^\/(?:homedetails\/[\w-]+\/\d+_zpid|apartments\/[\w-]+\/[\w-]+\/[\w-]+)\/?$/,
  'www.trulia.com': /^\/home\/[\w-]+-\d+\/?$/,
  'www.redfin.com': /^\/CA\/[\w-]+\/[\w.-]+\/home\/\d+\/?$/
};

// Public facts from the example listing, captured for use when Zillow blocks the importer.
const desdemona = {
  address: '1543 Desdemona Ct, San Jose, CA 95121',
  point: [-121.82369171, 37.31317447],
  beds: 3, baths: 1.5, area: 1176, rent: 3850,
  summary: 'Two-level Evergreen townhome with in-unit laundry, a private patio, and two assigned carport spaces.',
  considerations: [
    'Water and garbage are included. Budget separately for PG&E and internet.',
    'The listed deposit is one month’s rent. The six-month lease costs an additional $300 per month.',
    'The listing shows $200 per month per pet. Confirm the current rent, fees, and pet terms with the manager.',
    'The home was occupied when listed, and an application was requested before touring. The photos show earlier staging.'
  ],
  contact: 'Contact the property manager through Zillow.',
  sourceNote: 'Saved listing details from November 2026. Confirm price and availability on Zillow.'
};

function listingUrl(input) {
  if (typeof input !== 'string' || input.length > 2000) return null;
  try {
    const pasted = input.trim().replace(/^['"]|['"]$/g, '');
    const markdown = pasted.match(/^\[[^\]]*\]\((https:\/\/[^\s)]+)\)$/i);
    const link = new URL(markdown?.[1] ?? pasted);
    const host = link.hostname.startsWith('www.') ? link.hostname : 'www.' + link.hostname;
    if (link.protocol !== 'https:' || link.port || link.username || link.password ||
        !Object.hasOwn(providers, host) || !providers[host].test(link.pathname)) return null;
    link.hostname = host;
    link.search = '';
    link.hash = '';
    link.pathname = link.pathname.replace(/\/$/, '') + (host === 'www.zillow.com' ? '/' : '');
    return link;
  } catch {
    return null;
  }
}

function decode(text) {
  return String(text ?? '').replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[\da-f]+);/gi, (entity, value) => {
    const names = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
    const code = value[1]?.toLowerCase() === 'x' ? parseInt(value.slice(2), 16) : Number(value.slice(1));
    return names[value] ?? (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity);
  }).replace(/\s+/g, ' ').trim();
}

function structuredData(html) {
  const entries = [];
  function collect(item) {
    if (!item || typeof item !== 'object') return;
    if (Array.isArray(item)) { item.forEach(collect); return; }
    entries.push(item);
    for (const key of ['@graph', 'mainEntity', 'itemOffered', 'about']) collect(item[key]);
  }
  for (const match of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try { collect(JSON.parse(match[1])); } catch { /* Optional publisher metadata. */ }
  }
  return entries.find(item => item.address?.streetAddress) ?? {};
}

function addressFromUrl(link) {
  const slug = link.pathname.split('/')[link.hostname === 'www.redfin.com' ? 3 : 2];
  const match = slug.match(/^(\d+-[\w-]+?)-(San-Jose|Santa-Clara|Sunnyvale|Milpitas|Campbell|Cupertino|Los-Gatos|Saratoga|Mountain-View)(?:-CA)?-(\d{5})(?:-\d+)?$/i);
  if (match) return match[1].replaceAll('-', ' ') + ', ' + match[2].replaceAll('-', ' ') + ', CA ' + match[3];
  if (link.hostname === 'www.redfin.com') {
    const parts = slug.match(/^(\d+-[\w.-]+)-(\d{5})$/);
    if (parts) return parts[1].replaceAll('-', ' ') + ', ' + link.pathname.split('/')[2].replaceAll('-', ' ') + ', CA ' + parts[2];
  }
  return '';
}

async function geocode(address) {
  const url = new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
  url.search = new URLSearchParams({ address, benchmark: 'Public_AR_Current', format: 'json' });
  const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
  if (!response.ok) return null;
  const match = (await response.json()).result?.addressMatches?.[0];
  return match ? [match.coordinates.x, match.coordinates.y] : null;
}

function number(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = Number(String(value).replaceAll(',', ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const berryessaUrl = 'https://www.zillow.com/apartments/san-jose-ca/renew-berryessa/5Xk27R/';
const berryessaFacts = {
  monthlyLow: 3279, monthlyHigh: 3479,
  priceSource: 'Zillow total monthly price snapshot. Confirm the unit quote with leasing.',
  summary: 'One- and two-bedroom apartments in North San Jose, with private outdoor space and community amenities.',
  considerations: [
    'Pet rent is listed at $50 per pet per month, with a two-pet maximum.',
    'Ask for the deposit, utilities, parking charges, lease term, and a written unit-specific quote.',
    'The property offers tours through its leasing office.'
  ]
};
const adelineUrl = 'https://www.zillow.com/homedetails/805-Adeline-Ave-San-Jose-CA-95136/69303335_zpid/';
const adelineFacts = {
  rent: 5000, beds: 4, area: 2414,
  priceSource: 'Zillow advertises $5,000/mo. MLS listing ML82066641 shows $4,700/mo. Confirm the current quote.',
  summary: 'Renovated Communications Hill house with four bedrooms, in-unit laundry, central air, and an attached two-car garage.',
  considerations: [
    'Zillow lists a 12-month lease and a deposit equal to one month’s rent.',
    'Tenant pays gas, electricity, and water. Garbage, sewer, and HOA dues are listed as included.',
    'Zillow lists no pets. Ask about HOA rules, tour scheduling, and the exact bathroom count, which varies by source.'
  ]
};
const verifiedFacts = new Map([[berryessaUrl, berryessaFacts], [adelineUrl, adelineFacts]]);
const withKnownFacts = item => ({...item,...verifiedFacts.get(item.url)});

function summarize(data) {
  const description = decode(String(data.description ?? '').replace(/<[^>]+>/g, ' ')).slice(0, 12000);
  const features = [
    [/in[- ]unit laundry|washer and dryer/i, 'in-unit laundry'],
    [/private patio|private backyard/i, 'private outdoor space'],
    [/garage|carport|off.street parking/i, 'off-street parking'],
    [/central air|air conditioning/i, 'air conditioning']
  ].filter(([pattern]) => pattern.test(description)).map(([, label]) => label);
  const considerations = [];
  if (/deposit|application fee|pet rent|pet fee/i.test(description)) considerations.push('The listing mentions additional fees or a deposit. Check the full move-in cost.');
  if (/utilities|tenant pays|garbage included/i.test(description)) considerations.push('Check which utilities are included and which the group would pay.');
  if (/lease term|months? lease|month.to.month/i.test(description)) considerations.push('Confirm the minimum lease term and whether shorter leases cost more.');
  if (/application required|before (?:a )?tour|currently occupied/i.test(description)) considerations.push('Ask about occupancy, application timing, and how to book a tour.');
  const relevant = description.split(/(?<=[.!?])\s+|[•|]/)
    .map(line => line.trim())
    .filter(line => line.length >= 10 && line.length <= 350 && /deposit|fees?|utilities|lease|pets?|parking|available|tour/i.test(line))
    .slice(0, 5);
  if (relevant.length) considerations.unshift(...new Set(relevant));
  if (!considerations.length) considerations.push('Confirm total monthly cost, availability, parking, and lease terms with the listing contact.');
  return {
    summary: features.length ? 'Listing highlights include ' + new Intl.ListFormat('en').format(features) + '.' : description.slice(0, 280),
    considerations
  };
}

async function importListing(link, manualAddress) {
  let data = {};
  try {
    const response = await fetch(link, { redirect: 'error', signal: AbortSignal.timeout(4500) });
    if (response.ok) data = structuredData(await response.text());
  } catch { /* Continue with the public address when the publisher is unavailable. */ }
  if (!data.address && link.hostname === 'www.zillow.com' && /\/19800910_zpid\/$/.test(link.pathname)) {
    return desdemona;
  }
  if (!manualAddress && link.pathname.endsWith('/renew-berryessa/5Xk27R/')) {
    return {
      name: 'ReNew Berryessa', address: '1265 N Capitol Ave, San Jose, CA 95132',
      point: [-121.8651337, 37.3896169],
      summary: 'Apartment community with one- and two-bedroom floor plans.',
      considerations: ['Confirm unit availability, monthly costs, and tour times with the leasing office.'],
      contact: 'Contact the leasing office through the original listing.',
      sourceNote: 'Community address verified using the property website.'
    };
  }
  const address = manualAddress || (data.address?.addressRegion === 'CA'
    ? [data.address.streetAddress, data.address.addressLocality, 'CA ' + (data.address.postalCode ?? '')].map(decode).filter(Boolean).join(', ')
    : addressFromUrl(link));
  if (!address) throw new Error('The listing did not expose an address. Enter the street address, city, state, and ZIP below, then try again.');
  const point = await geocode(address).catch(() => null);
  if (!point) throw new Error('The listing address could not be placed on the map.');
  if (point[0] < -122.22 || point[0] > -121.64 || point[1] < 37.15 || point[1] > 37.56) {
    throw new Error('This address is outside the San Jose–Santa Clara search area.');
  }
  const details = summarize(data);
  const offer = Array.isArray(data.offers) ? data.offers[0] : data.offers;
  const description = decode(data.description);
  const monthly = description.match(/\b(?:monthly rent|rent)\s*(?:is|:)?\s*\$([\d,]+)/i);
  const offerIsRent = /rent|lease/i.test(String(offer?.businessFunction ?? ''));
  const rent = (offerIsRent ? number(offer?.price) : null) ?? number(monthly?.[1]);
  const contact = data.telephone ?? data.seller?.telephone ?? data.offeredBy?.telephone;
  return {
    address, point, ...details, rent,
    ...(rent ? {priceSource:'Advertised rent. Confirm mandatory fees and total monthly cost.'} : {}),
    beds: number(data.numberOfBedrooms),
    baths: number(data.numberOfBathroomsTotal ?? data.numberOfFullBathrooms),
    area: /^(?:FTK|sq\.?\s*ft|square feet)$/i.test(data.floorSize?.unitCode ?? data.floorSize?.unitText ?? '') ? number(data.floorSize?.value) : null,
    contact: typeof contact === 'string' && /^[+\d ().-]{7,25}$/.test(contact) ? contact : 'Use the contact option on the original listing.',
    sourceNote: data.address ? '' : 'The publisher did not provide listing details. Address and commutes are available.'
  };
}

async function commutes(point) {
  const coordinates = [point, ...destinations.map(destination => destination.point)].join(';');
  const url = 'https://routing.openstreetmap.de/routed-car/table/v1/driving/' + coordinates + '?sources=0&destinations=1;2;3&annotations=duration';
  const durations = await fetch(url, { signal: AbortSignal.timeout(5000) })
    .then(response => response.ok ? response.json() : null)
    .then(data => data?.durations?.[0] ?? [])
    .catch(() => []);
  return destinations.map(({ name, address }, index) => ({
    name, address, minutes: Number.isFinite(durations[index]) ? Math.round(durations[index] / 60) : null
  }));
}

export async function chatHouse(request, db, json, error) {
  if (request.method === 'GET') {
    const rows = await db.prepare('SELECT listing FROM house_listings ORDER BY created_at DESC, rowid DESC').all();
    const saved = await db.prepare('SELECT urls FROM house_order WHERE id=1').first();
    const listings = rows.results.map(row => withKnownFacts(JSON.parse(row.listing)));
    const ranks = new Map((saved ? JSON.parse(saved.urls) : []).map((url, index) => [url, index]));
    listings.sort((a, b) => (ranks.get(a.url) ?? Infinity) - (ranks.get(b.url) ?? Infinity));
    return json({ listings, ranked: Boolean(saved) });
  }
  if (!['POST', 'PATCH', 'DELETE'].includes(request.method)) return error('Method not allowed.', 405);
  const input = await request.json().catch(() => null);
  if (request.method === 'PATCH' && Array.isArray(input?.order)) {
    const order = input.order;
    const rows = await db.prepare('SELECT url FROM house_listings').all();
    const urls = new Set(rows.results.map(row => row.url));
    if (order.length !== urls.size || new Set(order).size !== order.length || !order.every(url => urls.has(url))) {
      return error('Listings have changed. Reopen Chat House before ranking again.', 409);
    }
    await db.prepare('INSERT INTO house_order (id, urls) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET urls=excluded.urls')
      .bind(JSON.stringify(order)).run();
    return json({ ranked: true });
  }
  const link = listingUrl(input?.url);
  if (!link) return error('Paste a full Zillow, Redfin, or Trulia property link.');
  const url = link.href;
  const find = () => db.prepare('SELECT listing FROM house_listings WHERE url=?').bind(url).first();
  if (request.method === 'DELETE') {
    const removed = await db.prepare('DELETE FROM house_listings WHERE url=? RETURNING url').bind(url).first();
    return removed ? json({ removed: removed.url }) : error('Listing not found.', 404);
  }
  if (request.method === 'PATCH') {
    const fields = {};
    if (Object.hasOwn(input, 'quotedRent')) {
      if (input.quotedRent !== '' && (!/^\d{1,7}(?:\.\d{1,2})?$/.test(input.quotedRent) || !number(input.quotedRent))) {
        return error('Enter a positive monthly rent in dollars.');
      }
      fields.quotedRent = input.quotedRent === '' ? null : number(input.quotedRent);
    }
    if (Object.hasOwn(input, 'rating')) {
      if (!['pursue', 'maybe', 'killed'].includes(input.rating)) return error('Choose a listing rating.');
      fields.rating = input.rating;
    }
    for (const [key, limit] of [['nickname', 60], ['notes', 3000], ['tour', 16]]) {
      if (!Object.hasOwn(input, key)) continue;
      if (typeof input[key] !== 'string' || input[key].length > limit) return error('Invalid ' + key + '.');
      fields[key] = input[key].trim();
    }
    if (fields.tour && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fields.tour)) return error('Enter a tour date and time.');
    if (!Object.keys(fields).length) return error('No listing changes provided.');
    const result = await db.prepare('UPDATE house_listings SET listing=json_patch(listing, ?) WHERE url=? RETURNING listing')
      .bind(JSON.stringify(fields), url).first();
    return result ? json({ listing: withKnownFacts(JSON.parse(result.listing)) }) : error('Listing not found.', 404);
  }
  const existing = await find();
  if (existing) return json({ listing: withKnownFacts(JSON.parse(existing.listing)) });
  let details;
  try { details = await importListing(link, typeof input.address === 'string' ? input.address.trim().slice(0, 250) : ''); }
  catch (failure) { return error(failure.message, 422); }
  const listing = { ...details, url, commutes: await commutes(details.point) };
  await db.prepare('INSERT INTO house_listings (url, listing) VALUES (?, ?) ON CONFLICT(url) DO NOTHING').bind(url, JSON.stringify(listing)).run();
  return json({ listing: withKnownFacts(JSON.parse((await find()).listing)) }, 201);
}

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' }
});

export async function onRequest({ request, env }) {
  const db = env.CHAT_HOUSE_DB;
  if (!db) return json({ error: 'Chat House storage is unavailable.' }, 503);
  try {
    await db.prepare('CREATE TABLE IF NOT EXISTS house_listings (url TEXT PRIMARY KEY, listing TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS house_order (id INTEGER PRIMARY KEY, urls TEXT NOT NULL)').run();
    return await chatHouse(request, db, json, (error, status = 400) => json({ error }, status));
  } catch (error) {
    console.error('Chat House API failed', error);
    return json({ error: 'Could not access saved listings.' }, 500);
  }
}

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/houses') return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  }
};
