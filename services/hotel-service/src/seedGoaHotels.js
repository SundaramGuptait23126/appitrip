import dotenv from 'dotenv';
import { isCloudinaryConfigured, uploadImageToCdn } from '../../shared/cloudinaryCdn.js';
import { clearCacheWhenReady } from '../../shared/redisCipher.js';
import { ensureHotelSchema, getPool } from './db.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

const COVER_POOL = [
  'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=900&q=80',
  'https://commons.wikimedia.org/wiki/Special:FilePath/Illuminated_fountain,_Taj_Exotica_Goa_2010.JPG?width=900',
  'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=900&q=80',
  'https://commons.wikimedia.org/wiki/Special:FilePath/Park_Hyatt_Goa_Resort_and_Spa.jpg?width=900',
  'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=900&q=80',
  'https://images.pexels.com/photos/258154/pexels-photo-258154.jpeg?cs=tinysrgb&dpr=1&w=1200',
  'https://images.pexels.com/photos/2259226/pexels-photo-2259226.jpeg?cs=tinysrgb&dpr=1&w=1200',
  'https://images.pexels.com/photos/7974839/pexels-photo-7974839.jpeg?h=800&w=1200&fit=crop',
  'https://images.unsplash.com/photo-1776761420535-086a228991d6?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1750176742907-bdaa828a8a1c?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1761225646548-bc92fea0dc72?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1563911302283-d2bc129e7570?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=900&q=80',
  'https://images.pexels.com/photos/14025910/pexels-photo-14025910.jpeg?cs=tinysrgb&dpr=1&w=1200'
];

const ROOM_POOL = [
  'https://images.unsplash.com/photo-1591088398332-8a7791972843?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1563911302283-d2bc129e7570?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1663174729156-1d2641bf83d2?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1797679331261-c1e1ef0ec869?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1744534637336-6110864236fc?auto=format&fit=crop&w=900&q=80',
  'https://images.pexels.com/photos/14025910/pexels-photo-14025910.jpeg?cs=tinysrgb&dpr=1&w=1200',
  'https://commons.wikimedia.org/wiki/Special:FilePath/Hotel_Room.jpg?width=900',
  'https://commons.wikimedia.org/wiki/Special:FilePath/Hotel_room.jpg?width=900',
  'https://commons.wikimedia.org/wiki/Special:FilePath/Hotel_Room_(32259665218).jpg?width=900'
];

const HOTELS_DATA = [
  {
    name: 'Goa Beachfront Resort & Villa',
    address: 'Calangute Beach Road, North Goa, Goa 403516',
    description: 'Private beach access, infinity pool & breakfast',
    price: 4299.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 18
  },
  {
    name: 'Manali Himalayan Pine Retreat',
    address: 'Old Manali, Near Mall Road, Himachal Pradesh 175131',
    description: 'Snow view cottages, bonfire & Mall Road transfer',
    price: 2899.0,
    checkin_time: '13:00',
    checkout_time: '10:30',
    stock: 14
  },
  {
    name: 'Jaipur Royal Heritage Haveli',
    address: 'MI Road, Pink City, Jaipur, Rajasthan 302001',
    description: 'Rooftop dining, palace tour & airport pickup',
    price: 3499.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 22
  },
  {
    name: 'Mumbai Marine Drive Sea Suite',
    address: 'Netaji Subhash Chandra Bose Road, Marine Drive, Mumbai 400020',
    description: 'Executive sea-facing rooms near business district',
    price: 6499.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 9
  },
  {
    name: 'Taj Exotica Resort & Spa, Goa',
    address: 'Calwaddo, Benaulim, Salcete, South Goa, Goa 403716',
    description: 'Mediterranean-style 5-star beachfront resort on Benaulim beach with Jiva Spa, pool villas & oceanfront dining.',
    price: 25000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 18
  },
  {
    name: 'The St. Regis Goa Resort',
    address: 'Mobor, Cavelossim, Salcete, South Goa, Goa 403731',
    description: '49-acre riverside & beachfront sanctuary in Cavelossim with private beach access, golf course & lagoon pools.',
    price: 22000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 14
  },
  {
    name: 'W Goa',
    address: 'Vagator Beach, Bardez, North Goa, Goa 403509',
    description: 'Vibrant luxury resort overlooking Vagator cliffs & Arabian Sea with WET deck infinity pool and AWAY Spa.',
    price: 20000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 12
  },
  {
    name: 'Taj Fort Aguada Resort & Spa, Goa',
    address: 'Sinquerim, Candolim, Bardez, North Goa, Goa 403515',
    description: 'Iconic 5-star resort set on 16th-century Portuguese fort ramparts overlooking Sinquerim Beach & Arabian Sea.',
    price: 18000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 20
  },
  {
    name: 'Alila Diwa Goa',
    address: '48/10, Adao Waddo, Majorda, Salcete, South Goa, Goa 403713',
    description: 'Serene luxury retreat amidst lush paddy fields near Majorda Beach featuring infinity pool & Spa Alila.',
    price: 12000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 16
  },
  {
    name: 'ITC Grand Goa, A Luxury Collection Resort & Spa',
    address: 'Arossim Beach, Cansaulim, Salcete, South Goa, Goa 403712',
    description: 'Indo-Portuguese village-inspired beachfront resort with multi-level lagoon pool, Kaya Kalp Spa & direct Arossim beach entry.',
    price: 18000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 22
  },
  {
    name: 'The LaLiT Golf & Spa Resort Goa',
    address: 'Raj Baga, Palolem, Canacona, South Goa, Goa 403702',
    description: 'All-suite resort along secluded Raj Baga beach with championship 9-hole golf course, Rejuve Spa & sea-view suites.',
    price: 12000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 15
  },
  {
    name: 'Grand Hyatt Goa',
    address: 'P.O. Bambolim, North Goa, Goa 403201',
    description: 'Palatial Indo-Portuguese estate overlooking Bambolim Bay with Shamana Spa, indoor lap pool & beachfront lawns.',
    price: 15000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 24
  },
  {
    name: 'JW Marriott Goa',
    address: 'Vaddy, Vagator, Bardez, North Goa, Goa 403509',
    description: 'Modern luxury property near Chapora Fort & Vagator Beach with rooftop infinity pool & family suites.',
    price: 18000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 19
  },
  {
    name: 'Novotel Goa Resort & Spa',
    address: 'Pinto Waddo, Candolim, Bardez, North Goa, Goa 403515',
    description: 'Tropical family resort minutes from Candolim Beach featuring sunken pool bar, kids zone & full-service spa.',
    price: 9000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 25
  },
  {
    name: 'Taj Cidade de Goa Heritage',
    address: 'Vainguinim Beach, Dona Paula, Goa 403004',
    description: 'Portuguese-inspired heritage beachfront resort on Vainguinim Beach with sea-facing cottages & private cove.',
    price: 15000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 17
  },
  {
    name: 'Lemon Tree Amarante Beach Resort',
    address: 'Vithaldas Vaddo, Candolim, North Goa, Goa 403515',
    description: 'Charming 15th-century Portuguese aesthetic resort steps from Candolim Beach with courtyard pool & Fresco Spa.',
    price: 5000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 28
  },
  {
    name: 'Ronil Goa - a JdV by Hyatt',
    address: 'Baga Road, Calangute, Bardez, North Goa, Goa 403516',
    description: 'Vibrant lifestyle boutique resort right off Calangute-Baga road featuring two pools & all-day Goan dining.',
    price: 10000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 21
  },
  {
    name: 'Azaya Beach Resort Goa',
    address: 'Mainado, Benaulim, South Goa, Goa 403716',
    description: 'Contemporary luxury resort on Benaulim sands offering plunge-pool suites, beachfront lounge & Prana Spa.',
    price: 14000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 16
  },
  {
    name: 'Hyatt Centric Candolim Goa',
    address: 'Survey No 141/1, Pilerne Candolim Road, Candolim, Goa 403515',
    description: 'Upscale lifestyle hotel near Candolim Beach with courtyard pool, craft cocktails & spacious modern rooms.',
    price: 9000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 22
  },
  {
    name: 'DoubleTree by Hilton Goa - Panaji',
    address: 'Kadamba Plateau, Panaji, Chimbel, Central Goa, Goa 403006',
    description: 'Hillside resort overlooking the Mandovi River with infinity pool, wellness spa & quick Old Goa access.',
    price: 7500.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 26
  },
  {
    name: 'Hard Rock Hotel Goa',
    address: '370/14, Porba Vaddo, Calangute, Bardez, North Goa, Goa 403516',
    description: 'Music-themed resort in the heart of Calangute with poolside entertainment, fitness center & Sound of Your Stay.',
    price: 6000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 30
  },
  {
    name: 'Acron Waterfront Resort',
    address: 'Baga River Bank, Bardez, Waddy, Baga, North Goa, Goa 403516',
    description: 'Boutique riverside resort where Baga River meets the sea, with infinity pool & acclaimed waterfront restaurant.',
    price: 8500.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 14
  },
  {
    name: 'Vivanta Goa, Panaji',
    address: 'EDC Complex, Patto Plaza, Panaji, Goa 403001',
    description: 'Contemporary city hotel in Panaji near Miramar Beach & Fontainhas with rooftop swimming pool & Jiva Spa.',
    price: 11000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 20
  },
  {
    name: 'Summerville Beach Resort',
    address: 'House No 135 A, Murvado, Candolim, North Goa, Goa 403515',
    description: 'Budget-friendly coastal resort close to Candolim Beach with outdoor swimming pool, balcony rooms & Wi-Fi.',
    price: 3500.0,
    checkin_time: '13:00',
    checkout_time: '11:00',
    stock: 24
  }
];

function pickRoomPhotos(idx) {
  return [
    ROOM_POOL[(idx * 3) % ROOM_POOL.length],
    ROOM_POOL[(idx * 3 + 1) % ROOM_POOL.length],
    ROOM_POOL[(idx * 3 + 2) % ROOM_POOL.length]
  ];
}

async function run() {
  await ensureHotelSchema();
  const db = getPool();

  let adminId = 1;
  try {
    const [admins] = await db.execute("SELECT id FROM auth_db.users WHERE role = 'admin' ORDER BY id ASC LIMIT 1");
    if (admins.length > 0) adminId = admins[0].id;
  } catch {
    adminId = 1;
  }

  const useCdn = isCloudinaryConfigured();
  const cdnUrlCache = new Map();
  const fallbackPool = { covers: [], rooms: [] };
  let cdnUploadedCount = 0;

  async function mirrorToCdn(url, folder, kind, idx) {
    if (!useCdn || !url) return url;
    const cacheKey = `${folder}:${url}`;
    if (cdnUrlCache.has(cacheKey)) return cdnUrlCache.get(cacheKey);
    try {
      const cdnUrl = await uploadImageToCdn(url, folder);
      cdnUrlCache.set(cacheKey, cdnUrl);
      fallbackPool[kind].push(cdnUrl);
      cdnUploadedCount += 1;
      return cdnUrl;
    } catch (err) {
      console.warn(`[seed-goa] skipped broken/throttled source (${url.slice(0, 48)}): ${err.message}`);
      const pool = fallbackPool[kind];
      return pool.length > 0 ? pool[idx % pool.length] : url;
    }
  }

  let inserted = 0;
  let updated = 0;

  for (let i = 0; i < HOTELS_DATA.length; i += 1) {
    const h = HOTELS_DATA[i];
    const coverSource = COVER_POOL[i % COVER_POOL.length];
    const roomSources = pickRoomPhotos(i);

    const hotelPhoto = await mirrorToCdn(coverSource, 'appitrip/hotels/covers', 'covers', i);
    const roomPhotos = await Promise.all(
      roomSources.map((img, rIdx) => mirrorToCdn(img, 'appitrip/hotels/rooms', 'rooms', i + rIdx))
    );

    const [existing] = await db.execute('SELECT id FROM hotels WHERE name = ? LIMIT 1', [h.name]);
    if (existing.length === 0) {
      await db.execute(
        `INSERT INTO hotels
          (name, address, description, hotel_photo, room_photos, price, checkin_time, checkout_time, stock, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          h.name,
          h.address,
          h.description,
          hotelPhoto,
          JSON.stringify(roomPhotos),
          h.price,
          h.checkin_time,
          h.checkout_time,
          h.stock,
          adminId
        ]
      );
      inserted += 1;
    } else {
      await db.execute(
        `UPDATE hotels
         SET address = ?, description = ?, hotel_photo = ?, room_photos = ?, price = ?, checkin_time = ?, checkout_time = ?, stock = ?
         WHERE id = ?`,
        [
          h.address,
          h.description,
          hotelPhoto,
          JSON.stringify(roomPhotos),
          h.price,
          h.checkin_time,
          h.checkout_time,
          h.stock,
          existing[0].id
        ]
      );
      updated += 1;
    }
  }

  await clearCacheWhenReady('hotels:all');
  console.log(
    `[seed-goa] Done! Inserted ${inserted}, updated ${updated} hotels (${cdnUploadedCount} unique images uploaded to Cloudinary CDN).`
  );
  await db.end();
  process.exit(0);
}

run().catch((err) => {
  console.error('[seed-goa] failed:', err);
  process.exit(1);
});
