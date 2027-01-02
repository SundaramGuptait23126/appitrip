export function formatTime12h(time24) {
  if (!time24 || !time24.includes(':')) return time24 || '02:00 PM';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${suffix}`;
}

export function toIsoDate(dt) {
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(isoDate, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  return toIsoDate(new Date(base.getFullYear(), base.getMonth(), base.getDate() + days));
}

export function getDefaultStayDates() {
  const checkIn = toIsoDate(new Date());
  return {
    checkIn,
    checkOut: addDaysIso(checkIn, 1)
  };
}

export function applyStayDateSelection(mode, selectedIso, currentCheckIn, currentCheckOut) {
  if (mode === 'checkin') {
    const checkOut = currentCheckOut > selectedIso ? currentCheckOut : addDaysIso(selectedIso, 1);
    return { checkIn: selectedIso, checkOut, nextMode: 'checkout' };
  }
  if (selectedIso <= currentCheckIn) {
    return { checkIn: selectedIso, checkOut: addDaysIso(selectedIso, 1), nextMode: 'checkout' };
  }
  return { checkIn: currentCheckIn, checkOut: selectedIso, nextMode: null };
}

export function formatDateDisplay(isoDate) {
  const dt = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(dt.getTime())) {
    return { day: '27', monthYear: "Dec'26", weekday: 'Sunday', shortLabel: 'Sun, 27 Dec 2026' };
  }
  const day = dt.getDate();
  const month = dt.toLocaleDateString('en-US', { month: 'short' });
  const yr = String(dt.getFullYear()).slice(-2);
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'long' });
  const shortWeekday = dt.toLocaleDateString('en-US', { weekday: 'short' });
  return {
    day,
    monthYear: `${month}'${yr}`,
    weekday,
    shortLabel: `${shortWeekday}, ${day} ${month} ${dt.getFullYear()}`
  };
}

export function computeNights(checkIn, checkOut) {
  const start = new Date(`${checkIn}T00:00:00`);
  const end = new Date(`${checkOut}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diff = Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return diff >= 1 && diff <= 60 ? diff : 1;
}

export const BOOKING_COUPONS = [
  {
    code: 'APPISMARTSAVING',
    label: 'Instant Discount on AppiTrip Stays',
    flat: 448,
    badge: '₹448 off'
  },
  {
    code: 'APPIBAJAJEMI',
    label: 'Bajaj Finserv NoCost EMI Paymode Offer - Get INR 226 Off',
    flat: 226,
    badge: '₹226 off'
  },
  {
    code: 'APPIDEAL',
    label: 'Great Discounts for You. Get INR 286 Off!',
    flat: 286,
    badge: '₹286 off'
  },
  {
    code: 'APPICBIPLAT',
    label: 'Platinum Debit Card Offer - Get INR 226 Off!',
    flat: 226,
    badge: '₹226 off'
  },
  {
    code: 'APPICBISEL',
    label: 'Select Debit Card Offer - Get INR 283 Off!',
    flat: 283,
    badge: '₹283 off'
  }
];
