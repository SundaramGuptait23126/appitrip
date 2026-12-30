import crypto from 'node:crypto';

function getCloudinaryConfig() {
  if (process.env.CLOUDINARY_URL) {
    const u = new URL(process.env.CLOUDINARY_URL);
    if (u.protocol !== 'cloudinary:') {
      throw new Error('Invalid CLOUDINARY_URL protocol');
    }
    return {
      cloudName: u.hostname,
      apiKey: decodeURIComponent(u.username),
      apiSecret: decodeURIComponent(u.password)
    };
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

export function getCloudinaryCloudName() {
  try {
    return getCloudinaryConfig()?.cloudName || null;
  } catch {
    return null;
  }
}

export function isCloudinaryConfigured() {
  return Boolean(getCloudinaryCloudName());
}

function optimizeCdnUrl(secureUrl) {
  if (typeof secureUrl !== 'string') return secureUrl;
  return secureUrl.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
}

function signParams(params, apiSecret) {
  const sortedString = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sortedString}${apiSecret}`).digest('hex');
}

/**
 * Upload a data URL or remote image URL to Cloudinary via signed HTTPS REST API.
 * Credentials remain strictly on backend services.
 */
export async function uploadImageToCdn(source, folder = 'appitrip/hotels') {
  if (!source) return null;

  const config = getCloudinaryConfig();
  if (!config) return source;

  const trimmed = String(source).trim();
  if (trimmed.startsWith(`https://res.cloudinary.com/${config.cloudName}/`)) {
    return trimmed;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ folder, timestamp }, config.apiSecret);

  const formData = new FormData();
  formData.append('file', trimmed);
  formData.append('api_key', config.apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('signature', signature);
  formData.append('folder', folder);

  const endpoint = `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`;
  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(30_000)
  });

  const data = await response.json();
  if (!response.ok || !data.secure_url) {
    throw new Error(data.error?.message || `Cloudinary upload failed (${response.status})`);
  }

  return optimizeCdnUrl(data.secure_url);
}

/** Upload hotel cover and room photos to Cloudinary CDN in parallel (never store raw image blobs in MySQL). */
export async function uploadHotelMediaToCdn(hotelValue) {
  const hasMedia = Boolean(hotelValue.hotel_photo) || (hotelValue.room_photos || []).length > 0;
  if (hasMedia && !isCloudinaryConfigured()) {
    throw new Error('CLOUDINARY_URL is required on hotel-service to store hotel images on CDN');
  }

  const [hotelPhoto, roomPhotos] = await Promise.all([
    hotelValue.hotel_photo
      ? uploadImageToCdn(hotelValue.hotel_photo, 'appitrip/hotels/covers')
      : Promise.resolve(null),
    Promise.all(
      (hotelValue.room_photos || []).map((img) =>
        uploadImageToCdn(img, 'appitrip/hotels/rooms')
      )
    )
  ]);

  const cleanRoomPhotos = roomPhotos.filter(Boolean);
  if (
    (hotelPhoto && hotelPhoto.startsWith('data:')) ||
    cleanRoomPhotos.some((u) => u.startsWith('data:'))
  ) {
    throw new Error('CDN upload did not return a delivery URL');
  }

  return {
    ...hotelValue,
    hotel_photo: hotelPhoto,
    room_photos: cleanRoomPhotos
  };
}
