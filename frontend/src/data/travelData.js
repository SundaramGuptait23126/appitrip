export const CATEGORIES = [
  { id: 'flights', label: 'Flights', subtitle: 'Domestic & International Flights on AppiTrip' },
  {
    id: 'hotels',
    label: 'Hotels',
    badge: '20% OFF',
    subtitle: 'Book Domestic & International Hotels and Verified Stays'
  },
  { id: 'villas', label: 'Villas & Homestays', subtitle: 'Handpicked Private Villas, Cottages & Homestays' },
  { id: 'holidays', label: 'Holiday Packages', subtitle: 'Curated Holidays with Stays, Flights & Transfers' },
  { id: 'trains', label: 'Trains', badge: 'IRCTC', subtitle: 'Official IRCTC Train Search & Live PNR' },
  { id: 'buses', label: 'Buses', badge: 'redBus', subtitle: 'Official redBus AC Sleeper, Volvo & Intercity Bus Tickets' },
  { id: 'cabs', label: 'Cabs', subtitle: 'Outstation Cabs, Airport Transfers & Rentals' },
  { id: 'tours', label: 'Tours & Attractions', subtitle: 'Day Trips, Guided Activities & Theme Parks' },
  { id: 'visa', label: 'Visa', subtitle: 'Hassle-Free Tourist & Business Visa Assistance' },
  { id: 'forex', label: 'Forex', subtitle: 'Zero-Markup Multi-Currency Travel Cards' },
  { id: 'insurance', label: 'Insurance', subtitle: 'Instant Worldwide Medical & Trip Protection' }
];

export const TRENDING_SEARCHES = [
  'Goa, India',
  'Mumbai, India',
  'New Delhi, India',
  'Jaipur, India',
  'Dubai, UAE',
  'Bangkok, Thailand'
];

export const FARE_CHIPS = [
  { id: 'regular', label: 'Regular Fares', sub: 'Instant AppiTrip savings' },
  { id: 'student', label: 'Student Special', sub: 'Extra 8% ID discount', badge: 'HOT' },
  { id: 'family', label: 'Family & Kids', sub: 'Complimentary breakfast' },
  { id: 'gst', label: 'GST Invoice', sub: 'Business trip billing', badge: 'NEW' },
  { id: 'freecancel', label: 'Free Cancellation', sub: 'Zero risk flexibility' }
];

export const VACATION_THEMES = [
  'All Getaways',
  'Beach Vacations',
  'Mountains Calling',
  'Stay Like Royals',
  'International Escapes'
];

export const POPULAR_MOSAIC = [
  {
    city: 'Goa',
    preferredMatch: 'Taj Exotica Resort & Spa, Goa',
    theme: 'Beach Vacations',
    tagline: 'Sun-kissed beaches, infinity pools & vibrant nightlife stays',
    tag: 'MOST BOOKED',
    featured: true,
    gradient: 'linear-gradient(155deg, #0284c7 0%, #0369a1 45%, #0f172a 100%)'
  },
  {
    city: 'Manali',
    preferredMatch: 'Apple Country Resort, Manali',
    theme: 'Mountains Calling',
    tagline: 'Snow-capped peaks, pine chalets & Mall Road retreats',
    tag: 'HILL ESCAPE',
    gradient: 'linear-gradient(155deg, #0d9488 0%, #1e3a8a 60%, #0f172a 100%)'
  },
  {
    city: 'Jaipur',
    preferredMatch: 'Rambagh Palace, Jaipur',
    theme: 'Stay Like Royals',
    tagline: 'Palace courtyards, heritage havelis & rooftop dining',
    tag: 'HERITAGE',
    gradient: 'linear-gradient(155deg, #e11d48 0%, #9f1239 50%, #1e1b4b 100%)'
  },
  {
    city: 'Dubai',
    preferredMatch: 'Atlantis The Royal, Dubai',
    theme: 'International Escapes',
    tagline: 'Marina skyline suites, desert resorts & luxury shopping',
    tag: 'LUXURY',
    gradient: 'linear-gradient(155deg, #d97706 0%, #92400e 50%, #111827 100%)'
  },
  {
    city: 'Bangkok',
    preferredMatch: 'Mandarin Oriental, Bangkok',
    theme: 'International Escapes',
    tagline: 'Riverside 5-star icons, street markets & Sukhumvit stays',
    tag: 'TRENDING',
    gradient: 'linear-gradient(155deg, #7c3aed 0%, #4338ca 55%, #0f172a 100%)'
  }
];

export const OFFER_TABS = [
  'Hotels',
  'All Offers',
  'Flights',
  'Holidays',
  'Trains',
  'Cabs',
  'Bank Offers'
];

export const OFFERS = [
  {
    id: 1,
    category: 'Hotels',
    badge: 'DOM HOTELS',
    status: 'LIVE',
    validity: 'Valid till 31 Jan',
    title: 'EXTRA 10% OFF* ON VERIFIED STAYS',
    subtitle: 'Instant savings across Goa, Mumbai, Delhi & Jaipur resorts.',
    code: 'APPITRIP10',
    accent: 'linear-gradient(135deg, #0ea5e9 0%, #1d4ed8 100%)'
  },
  {
    id: 2,
    category: 'Hotels',
    badge: 'LUXURY STAYS',
    status: 'ENDS SOON',
    validity: 'Member Special',
    title: 'FLAT ₹448 SMART SAVING ON BOOKINGS',
    subtitle: 'Complimentary breakfast perks & flexible check-in benefits.',
    code: 'APPISMARTSAVING',
    accent: 'linear-gradient(135deg, #ff6d38 0%, #e11d48 100%)'
  },
  {
    id: 3,
    category: 'Flights',
    badge: 'INTL DEALS',
    status: 'LIVE',
    validity: 'Limited Period',
    title: 'FLAT 12% OFF* ON FIRST BOOKING',
    subtitle: 'Unlock instant discounts on stays & curated holiday escapes.',
    code: 'APPITRIP',
    accent: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)'
  },
  {
    id: 4,
    category: 'Bank Offers',
    badge: 'BANK & UPI',
    status: 'LIVE',
    validity: 'All Cards & UPI',
    title: 'UP TO ₹286 INSTANT BANK DISCOUNT',
    subtitle: 'Valid on leading Credit Cards & instant UPI payments on AppiTrip.',
    code: 'APPIDEAL',
    accent: 'linear-gradient(135deg, #4f46e5 0%, #1e1b4b 100%)'
  }
];

export const FLAGSHIP_HOTELS = [
  {
    name: 'Taj Hotels',
    tag: 'TAJ',
    preferredMatch: 'The Taj Mahal Palace, Mumbai',
    gradient: 'linear-gradient(135deg, #1d4ed8 0%, #0f172a 100%)',
    location: 'Mumbai'
  },
  {
    name: 'Lords Hotels & Resorts',
    tag: 'LORDS',
    preferredMatch: 'Grand Hyatt Goa',
    gradient: 'linear-gradient(135deg, #c2410c 0%, #1e293b 100%)',
    location: 'Goa'
  },
  {
    name: 'DLS & Mountain Retreats',
    tag: 'DLS',
    preferredMatch: 'Wildflower Hall, An Oberoi Resort, Shimla',
    gradient: 'linear-gradient(135deg, #0f766e 0%, #1e293b 100%)',
    location: 'Shimla'
  },
  {
    name: 'Ginger & City Stays',
    tag: 'GINGER',
    preferredMatch: 'The Taj Mahal Hotel, New Delhi',
    gradient: 'linear-gradient(135deg, #be123c 0%, #1f2937 100%)',
    location: 'New Delhi'
  }
];

export const DESTINATIONS = [
  {
    city: 'Goa',
    desc: 'Hotels, Budget Hotels, Resorts, Best Hotels, North Goa, Villas',
    gradient: 'linear-gradient(135deg, #0284c7, #38bdf8)'
  },
  {
    city: 'Delhi',
    desc: 'Hotels, Budget Hotels, Resorts, Best Hotels, Near IGI Airport',
    gradient: 'linear-gradient(135deg, #d97706, #fbbf24)'
  },
  {
    city: 'Bangalore',
    desc: 'Hotels, Budget Hotels, Resorts, Near Airport, Tech Corridor',
    gradient: 'linear-gradient(135deg, #059669, #34d399)'
  },
  {
    city: 'Ooty',
    desc: 'Hotels, Resorts, Cottages, Budget Hotels, Homestay',
    gradient: 'linear-gradient(135deg, #16a34a, #86efac)'
  },
  {
    city: 'Mumbai',
    desc: 'Hotels, Budget Hotels, Resorts, Marine Drive, Airport Stays',
    gradient: 'linear-gradient(135deg, #2563eb, #60a5fa)'
  },
  {
    city: 'Shimla',
    desc: 'Hotels, Budget Hotels, Best Hotels, Resorts, Near Mall Road',
    gradient: 'linear-gradient(135deg, #0d9488, #5eead4)'
  },
  {
    city: 'Jaipur',
    desc: 'Hotels, Resorts, Heritage Havelis, Pink City, Palace Stays',
    gradient: 'linear-gradient(135deg, #e11d48, #fda4af)'
  },
  {
    city: 'Manali',
    desc: 'Hotels, Resorts, Mountain Cabins, Near Mall Road',
    gradient: 'linear-gradient(135deg, #4f46e5, #a5b4fc)'
  },
  {
    city: 'Dubai',
    desc: 'Hotels, 5 Star Hotels, Marina Suites, Palm Resorts',
    gradient: 'linear-gradient(135deg, #b45309, #fcd34d)'
  },
  {
    city: 'Singapore',
    desc: 'Hotels, 5 Star Hotels, Orchard Road, Sentosa Resorts',
    gradient: 'linear-gradient(135deg, #7c3aed, #c4b5fd)'
  },
  {
    city: 'Bangkok',
    desc: 'Hotels, Riverside Icons, Sukhumvit Boutique Stays',
    gradient: 'linear-gradient(135deg, #db2777, #f9a8d4)'
  },
  {
    city: 'Pattaya',
    desc: 'Hotels, Beachfront Resorts, Central Pattaya Suites',
    gradient: 'linear-gradient(135deg, #0369a1, #7dd3fc)'
  }
];
