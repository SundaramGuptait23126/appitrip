import dotenv from 'dotenv';
import { seedHotels } from './seedRunner.js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

const ROOM_POOL = [
  'https://live.staticflickr.com/8483/8281452357_75c9ce5c75_b.jpg',
  'https://live.staticflickr.com/8149/7443709666_bef4983e45_b.jpg',
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Canopy_bed_of_Khan_Pool_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg/960px-Canopy_bed_of_Khan_Pool_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg',
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Canopy_bed_of_Amantaka_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg/960px-Canopy_bed_of_Amantaka_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg',
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b1/Lobby_lounge_of_Amantaka_Suite_Amantaka_luxury_Resort_%26_Hotel_Luang_Prabang_Laos.jpg/960px-Lobby_lounge_of_Amantaka_Suite_Amantaka_luxury_Resort_%26_Hotel_Luang_Prabang_Laos.jpg',
  'https://live.staticflickr.com/98/248537344_6845be0b5f_b.jpg',
  'https://live.staticflickr.com/3283/2842716380_56cf8db3f3_b.jpg',
  'https://live.staticflickr.com/6170/6139887889_d627196bb9_b.jpg',
  'https://live.staticflickr.com/6171/6139904565_a207d65b7b.jpg',
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/Leela_Palace_at_Kodhihalli.JPG/960px-Leela_Palace_at_Kodhihalli.JPG'
];

function roomsFor(idx) {
  return [
    ROOM_POOL[idx % ROOM_POOL.length],
    ROOM_POOL[(idx + 3) % ROOM_POOL.length],
    ROOM_POOL[(idx + 6) % ROOM_POOL.length]
  ];
}

export const CITY_HOTELS = [
  // === NEW DELHI ===
  {
    name: 'The Imperial, New Delhi',
    address: 'Janpath, Connaught Place, New Delhi, Delhi 110001',
    description: 'Iconic 1936 colonial-era landmark hotel on Janpath with museum art collection, palm courtyards & spa.',
    cover_photo: 'https://upload.wikimedia.org/wikipedia/commons/9/98/Imperial_Hotel%2C_Delhi.jpg',
    room_photos: roomsFor(0),
    price: 28500.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 16
  },
  {
    name: 'The Taj Mahal Hotel, New Delhi',
    address: 'No. 1, Man Singh Road, Lutyens Delhi, New Delhi, Delhi 110011',
    description: 'Distinguished luxury hotel in Lutyens Delhi featuring signature dining, outdoor pool & Jiva Spa.',
    cover_photo: 'https://upload.wikimedia.org/wikipedia/commons/f/fb/Exterior_view_of_Taj_Mahal_Hotel%2C_New_Delhi.jpg',
    room_photos: roomsFor(1),
    price: 24000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 20
  },
  {
    name: 'The Leela Palace New Delhi',
    address: 'Diplomatic Enclave, Chanakyapuri, New Delhi, Delhi 110023',
    description: 'Opulent palace hotel in Chanakyapuri featuring rooftop temperature-controlled infinity pool & fine dining.',
    cover_photo: 'https://live.staticflickr.com/6118/6329646070_58c10e2b6e_b.jpg',
    room_photos: roomsFor(2),
    price: 27000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 14
  },
  {
    name: 'Bloomrooms @ Janpath, New Delhi',
    address: '1 Janpath Lane, Connaught Place, New Delhi, Delhi 110001',
    description: 'Crisp boutique budget-friendly stay steps from Connaught Place metro with cafe & fast Wi-Fi.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/View_of_Central_Delhi_from_Taj_Mahal_Hotel.jpg/960px-View_of_Central_Delhi_from_Taj_Mahal_Hotel.jpg',
    room_photos: roomsFor(3),
    price: 3899.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 25
  },

  // === MUMBAI ===
  {
    name: 'The Taj Mahal Palace, Mumbai',
    address: 'Apollo Bunder, Colaba, Mumbai, Maharashtra 400001',
    description: 'Historic sea-facing flagship overlooking the Gateway of India with heritage suites & iconic dining.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b3/Taj_Mahal_Palace_Hotel_photo.jpg/960px-Taj_Mahal_Palace_Hotel_photo.jpg',
    room_photos: roomsFor(4),
    price: 32000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 18
  },
  {
    name: 'Trident, Nariman Point, Mumbai',
    address: 'CR 2, Nariman Point, Marine Drive, Mumbai, Maharashtra 400021',
    description: 'Sleek coastal high-rise offering panoramic Marine Drive views, outdoor pool & business suites.',
    cover_photo: 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Oberoi-Hotel.jpg',
    room_photos: roomsFor(5),
    price: 15500.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 22
  },
  {
    name: 'The Leela Mumbai',
    address: 'Sahar Airport Road, Andheri East, Mumbai, Maharashtra 400059',
    description: 'Lush 11-acre urban resort oasis near Mumbai International Airport with cascading waterfalls & spa.',
    cover_photo: 'https://live.staticflickr.com/3079/3238625198_7e9dcff8f7_b.jpg',
    room_photos: roomsFor(6),
    price: 16500.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 19
  },
  {
    name: 'Ginger Hotel Andheri East, Mumbai',
    address: 'Mahakali Caves Road, MIDC, Andheri East, Mumbai, Maharashtra 400093',
    description: 'Smart mid-range lean-luxe hotel near SEEPZ & Mumbai Airport with 24x7 dining & fitness room.',
    cover_photo: 'https://live.staticflickr.com/3122/3182182533_9e314e8ac5_b.jpg',
    room_photos: roomsFor(7),
    price: 4299.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 30
  },

  // === JAIPUR ===
  {
    name: 'Rambagh Palace, Jaipur',
    address: 'Bhawani Singh Road, Rambagh, Jaipur, Rajasthan 302005',
    description: 'Former royal palace of the Maharaja of Jaipur with marble pavilions, peacocks & Royal Jiva Spa.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ef/Rambagh_Palace_hotel_Jaipur_lobby_courtyard.jpg/960px-Rambagh_Palace_hotel_Jaipur_lobby_courtyard.jpg',
    room_photos: roomsFor(8),
    price: 48000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 10
  },
  {
    name: 'Fairmont Jaipur',
    address: '2, RIICO Industrial Area, Kukas, Amer Road, Jaipur, Rajasthan 302028',
    description: 'Mughal-Rajput architectural grand hotel framed by the Aravalli Hills near Amer Fort.',
    cover_photo: 'https://live.staticflickr.com/7488/15789933280_2e47512a79_b.jpg',
    room_photos: roomsFor(9),
    price: 18500.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 20
  },
  {
    name: 'Lemon Tree Hotel, Bani Park Jaipur',
    address: 'Nirwan Marg, Sindhi Colony, Bani Park, Jaipur, Rajasthan 302016',
    description: 'Bright mid-range city hotel near Jaipur Railway Station with rooftop pool & Citrus Cafe.',
    cover_photo: 'https://live.staticflickr.com/8657/15354952194_172914c0f9_b.jpg',
    room_photos: roomsFor(0),
    price: 4499.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 24
  },

  // === UDAIPUR ===
  {
    name: 'Taj Lake Palace, Udaipur',
    address: 'Lake Pichola, Pichola, Udaipur, Rajasthan 313001',
    description: 'Iconic 18th-century white marble floating palace in the middle of Lake Pichola accessible by boat.',
    cover_photo: 'https://upload.wikimedia.org/wikipedia/commons/3/32/Udaipur_Lake_Palace.jpg',
    room_photos: roomsFor(1),
    price: 42000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 11
  },
  {
    name: 'The Leela Palace Udaipur',
    address: 'Lake Pichola, Odi Devra, Udaipur, Rajasthan 313001',
    description: 'Lakefront palace hotel offering panoramic City Palace views, lakeside pool & heritage suites.',
    cover_photo: 'https://images.unsplash.com/photo-1724947052687-e580b3010aad?auto=format&fit=crop&w=900&q=80',
    room_photos: roomsFor(2),
    price: 36000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 13
  },
  {
    name: 'Trident, Udaipur',
    address: 'Haridas Ji Ki Magri, Mulla Talai, Udaipur, Rajasthan 313001',
    description: 'Serene 43-acre lakeside estate with landscaped gardens & family pools near Lake Pichola.',
    cover_photo: 'https://images.unsplash.com/photo-1724947053227-2335bf21d0ae?auto=format&fit=crop&w=900&q=80',
    room_photos: roomsFor(3),
    price: 12500.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 22
  },

  // === SHIMLA ===
  {
    name: 'The Oberoi Cecil, Shimla',
    address: 'Chaura Maidan, Shimla, Himachal Pradesh 171004',
    description: 'Grand 1884 heritage property with Burma teak wood interiors, heated indoor pool & cedar valley views.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Cecil_Oberoi_rear.jpg/960px-Cecil_Oberoi_rear.jpg',
    room_photos: roomsFor(4),
    price: 21000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 15
  },
  {
    name: 'Wildflower Hall, An Oberoi Resort, Shimla',
    address: 'Chharabra, Shimla, Himachal Pradesh 171012',
    description: 'Himalayan luxury sanctuary at 8,250 ft inside a 23-acre pine & cedar reserve with outdoor whirlpool.',
    cover_photo: 'https://live.staticflickr.com/128/336046420_369f7c2763_b.jpg',
    room_photos: roomsFor(5),
    price: 34000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 12
  },
  {
    name: 'Ginger Hotel Shimla',
    address: 'Cart Road, Near Mall Road Lift, Shimla, Himachal Pradesh 171001',
    description: 'Comfortable mid-range hill stay overlooking the Shimla valley with easy access to Mall Road.',
    cover_photo: 'https://live.staticflickr.com/181/380497334_06887d22de_b.jpg',
    room_photos: roomsFor(6),
    price: 4500.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 20
  },

  // === MANALI ===
  {
    name: 'Span Resort & Spa, Manali',
    address: 'Kullu-Manali Highway, Katrain, Manali, Himachal Pradesh 175129',
    description: 'Riverside luxury estate along the Beas River with private cottages, heated pool & mountain views.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/Clifftop_Cottage_-_Hotel_-_Leh%E2%80%93Manali_Highway_-_Palchan_-_Kullu_2014-05-10_2500.JPG/960px-Clifftop_Cottage_-_Hotel_-_Leh%E2%80%93Manali_Highway_-_Palchan_-_Kullu_2014-05-10_2500.JPG',
    room_photos: roomsFor(7),
    price: 12500.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 16
  },
  {
    name: 'Larisa Resort, Manali',
    address: 'Simsa Village, Kullu-Manali Road, Manali, Himachal Pradesh 175131',
    description: 'Boutique Himalayan orchard resort in Simsa featuring slate-roofed cottages & snow-peak terraces.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/Cottage_Simsa_Manali_Himachal_May24_A7CR_00117.jpg/960px-Cottage_Simsa_Manali_Himachal_May24_A7CR_00117.jpg',
    room_photos: roomsFor(8),
    price: 8900.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 14
  },
  {
    name: 'Apple Country Resort, Manali',
    address: 'Log Huts Area, Hadimba Temple Road, Manali, Himachal Pradesh 175131',
    description: 'Scenic hill resort surrounded by apple orchards with mountain-facing balconies & spa.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Cottages_Simsa_Manali_Himachal_May24_A7CR_00116.jpg/960px-Cottages_Simsa_Manali_Himachal_May24_A7CR_00116.jpg',
    room_photos: roomsFor(9),
    price: 3999.0,
    checkin_time: '13:00',
    checkout_time: '10:30',
    stock: 22
  },

  // === BANGALORE ===
  {
    name: 'The Leela Palace Bengaluru',
    address: '23, Kodihalli, Old Airport Road, Bengaluru, Bangalore, Karnataka 560008',
    description: 'Majestic Vijayanagara-inspired palace hotel surrounded by 7 acres of gardens & lagoon pool.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/05/Leela_Palace_view.JPG/960px-Leela_Palace_view.JPG',
    room_photos: roomsFor(0),
    price: 19500.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 18
  },
  {
    name: 'Taj West End, Bangalore',
    address: '25, Race Course Road, High Grounds, Bangalore, Karnataka 560001',
    description: 'Historic 20-acre botanical garden sanctuary in central Bangalore featuring heritage villas & Jiva Spa.',
    cover_photo: 'https://images.unsplash.com/photo-1695124571367-bfa0878685c5?auto=format&fit=crop&w=900&q=80',
    room_photos: roomsFor(1),
    price: 17000.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 15
  },
  {
    name: 'Bloom Hotel Indiranagar, Bangalore',
    address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bangalore, Karnataka 560038',
    description: 'Modern boutique business hotel in Indiranagar with CloudBed mattresses, cafe & metro proximity.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Leela_Palace_view_4.JPG/960px-Leela_Palace_view_4.JPG',
    room_photos: roomsFor(2),
    price: 3799.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 28
  },

  // === OOTY ===
  {
    name: 'Savoy, Ooty - IHCL SeleQtions',
    address: '77, Sylks Road, Ooty, Tamil Nadu 643001',
    description: '19th-century Nilgiri colonial cottage estate spread over 6 acres with heritage lawns & fireplaces.',
    cover_photo: 'https://live.staticflickr.com/5282/5195104648_cd1931f4d0_b.jpg',
    room_photos: roomsFor(3),
    price: 16500.0,
    checkin_time: '14:00',
    checkout_time: '12:00',
    stock: 14
  },
  {
    name: 'West Downs Heritage Resort, Ooty',
    address: 'West Downs Road, Near Ooty Lake, Ooty, Tamil Nadu 643001',
    description: 'Historic hill station heritage bungalow retreat overlooking misty Nilgiri slopes & gardens.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/West_Downs_-_The_Heritage_Resort.jpg/960px-West_Downs_-_The_Heritage_Resort.jpg',
    room_photos: roomsFor(4),
    price: 6800.0,
    checkin_time: '13:00',
    checkout_time: '11:00',
    stock: 18
  },
  {
    name: 'Sterling Ooty Fern Hill',
    address: 'Kundah House Road, Fern Hill, Ooty, Tamil Nadu 643004',
    description: 'Pine-surrounded hillside resort near Ooty Lake offering valley suites, bonfire & indoor recreation.',
    cover_photo: 'https://live.staticflickr.com/5162/5195105644_b5917bfd50_b.jpg',
    room_photos: roomsFor(5),
    price: 4999.0,
    checkin_time: '14:00',
    checkout_time: '11:00',
    stock: 22
  },

  // === DUBAI ===
  {
    name: 'Atlantis The Royal, Dubai',
    address: 'Crescent Road, Palm Jumeirah, Dubai, UAE',
    description: 'Ultra-luxury architectural icon on Palm Jumeirah featuring sky pools, celebrity dining & private beach.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/56/Atlantis_The_Royal%2C_Dubai_1.jpg/960px-Atlantis_The_Royal%2C_Dubai_1.jpg',
    room_photos: roomsFor(6),
    price: 58000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 12
  },
  {
    name: 'Atlantis, The Palm, Dubai',
    address: 'Crescent Road, The Palm Jumeirah, Dubai, UAE',
    description: 'Ocean-themed flagship resort on Palm Jumeirah with Aquaventure Waterpark & underwater suites.',
    cover_photo: 'https://live.staticflickr.com/6192/6140455442_600e4932b4_b.jpg',
    room_photos: roomsFor(7),
    price: 38000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 18
  },

  // === SINGAPORE ===
  {
    name: 'Marina Bay Sands, Singapore',
    address: '10 Bayfront Avenue, Marina Bay, Singapore 018956',
    description: 'World-famous landmark resort with rooftop Sands SkyPark infinity pool & panoramic skyline views.',
    cover_photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c7/Marina_Bay_Sands_%28I%29.jpg/960px-Marina_Bay_Sands_%28I%29.jpg',
    room_photos: roomsFor(8),
    price: 45000.0,
    checkin_time: '15:00',
    checkout_time: '11:00',
    stock: 15
  },
  {
    name: 'Hilton Singapore Orchard',
    address: '333 Orchard Road, Orchard, Singapore 238867',
    description: 'Contemporary flagship hotel along Orchard Road shopping district with outdoor pool & fine dining.',
    cover_photo: 'https://live.staticflickr.com/7326/27887265996_7360833431_b.jpg',
    room_photos: roomsFor(9),
    price: 24500.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 20
  },

  // === BANGKOK ===
  {
    name: 'Mandarin Oriental, Bangkok',
    address: '48 Oriental Avenue, Bang Rak, Bangkok 10500, Thailand',
    description: 'Storied 140-year-old Chao Phraya riverfront icon offering Thai hospitality, butler service & spa.',
    cover_photo: 'https://upload.wikimedia.org/wikipedia/commons/e/e5/Mandarin_Oriental_Bangkok_Bang_Rak.jpg',
    room_photos: roomsFor(0),
    price: 35000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 14
  },
  {
    name: 'Millennium Hilton Bangkok',
    address: '123 Charoen Nakhon Road, Khlong San, Bangkok 10600, Thailand',
    description: 'Riverside skyscraper hotel with Three Sixty rooftop lounge, infinity pool & Chao Phraya river views.',
    cover_photo: 'https://live.staticflickr.com/4299/35927964740_12822c4f61_b.jpg',
    room_photos: roomsFor(1),
    price: 14500.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 24
  },

  // === PATTAYA ===
  {
    name: 'Hilton Pattaya',
    address: '333/101 Moo 9, Nongprue, Beach Road, Pattaya, Chonburi 20150, Thailand',
    description: 'Sleek beachfront resort atop Central Pattaya featuring sea-facing balconies & infinity pool.',
    cover_photo: 'https://live.staticflickr.com/6048/6306230656_a653e7621c_b.jpg',
    room_photos: roomsFor(2),
    price: 13500.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 20
  },
  {
    name: 'InterContinental Pattaya Resort',
    address: '437 Phra Tamnak Road, Pattaya City, Chonburi 20150, Thailand',
    description: 'Secluded cliffside tropical beachfront resort overlooking Koh Larn island with three lagoon pools.',
    cover_photo: 'https://live.staticflickr.com/3149/5750920555_d2bf24574a_b.jpg',
    room_photos: roomsFor(3),
    price: 16000.0,
    checkin_time: '15:00',
    checkout_time: '12:00',
    stock: 16
  }
];

async function run() {
  await seedHotels({ hotels: CITY_HOTELS, tag: 'seed-cities' });
  process.exit(0);
}

const isCliRun = process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url;
if (isCliRun) {
  run().catch((err) => {
    console.error('[seed-cities] failed:', err);
    process.exit(1);
  });
}
