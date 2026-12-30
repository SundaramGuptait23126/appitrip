import { useEffect, useState } from 'react';
import { gatewayApi } from '../lib/cipherClient.js';
import { compressImageFile } from '../lib/imageUtils.js';

const INITIAL_FORM = {
  name: '',
  address: '',
  description: '',
  hotel_photo: '',
  room_photos: [],
  price: '',
  checkin_time: '14:00',
  checkout_time: '11:00',
  stock: '10'
};

export function HotelRegistrationModal({ open, hotel, onClose, onSaved }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (hotel) {
      setForm({
        name: hotel.name || '',
        address: hotel.address || '',
        description: hotel.description || '',
        hotel_photo: hotel.hotel_photo || '',
        room_photos: Array.isArray(hotel.room_photos) ? hotel.room_photos : [],
        price: hotel.price !== undefined ? String(hotel.price) : '',
        checkin_time: hotel.checkin_time || '14:00',
        checkout_time: hotel.checkout_time || '11:00',
        stock: hotel.stock !== undefined ? String(hotel.stock) : '10'
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [open, hotel]);

  if (!open) return null;

  async function handleMainPhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const dataUrl = await compressImageFile(file);
      setForm((prev) => ({ ...prev, hotel_photo: dataUrl }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleRoomPhotosChange(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const remaining = Math.max(0, 6 - form.room_photos.length);
      const selected = files.slice(0, remaining);
      const compressed = await Promise.all(selected.map((f) => compressImageFile(f)));
      setForm((prev) => ({
        ...prev,
        room_photos: [...prev.room_photos, ...compressed]
      }));
      if (files.length > remaining) {
        setError('Maximum 6 room photos allowed per hotel');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving || uploading) return;
    setError('');
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        address: form.address,
        description: form.description,
        hotel_photo: form.hotel_photo,
        room_photos: form.room_photos,
        price: Number(form.price),
        checkin_time: form.checkin_time,
        checkout_time: form.checkout_time,
        stock: Number(form.stock || 10)
      };

      if (hotel?.id) {
        await gatewayApi.updateHotel(hotel.id, payload);
      } else {
        await gatewayApi.createHotel(payload);
      }
      onSaved(Boolean(hotel?.id));
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save hotel registration');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="hotel-reg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="hotel-reg-header">
          <div>
            <span className="admin-tag">ADMIN HOTEL PORTAL</span>
            <h2>{hotel?.id ? `Edit Hotel #${hotel.id}` : 'Register New Hotel on AppiTrip'}</h2>
          </div>
          <button type="button" className="modal-close static" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {error && <div className="modal-error">{error}</div>}

        <form onSubmit={handleSubmit} className="hotel-reg-form">
          <div className="reg-grid-2">
            <label className="reg-field">
              <span>Hotel Name *</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={150}
                placeholder="e.g., Grand Taj Sea Resort"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label className="reg-field">
              <span>Price Per Night (INR) *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="e.g., 4500"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </label>
          </div>

          <label className="reg-field">
            <span>Hotel Address *</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={255}
              placeholder="Street, City, State, PIN Code"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </label>

          <div className="reg-grid-3">
            <label className="reg-field">
              <span>Check-In Time *</span>
              <input
                type="time"
                required
                value={form.checkin_time}
                onChange={(e) => setForm({ ...form, checkin_time: e.target.value })}
              />
            </label>

            <label className="reg-field">
              <span>Check-Out Time *</span>
              <input
                type="time"
                required
                value={form.checkout_time}
                onChange={(e) => setForm({ ...form, checkout_time: e.target.value })}
              />
            </label>

            <label className="reg-field">
              <span>Available Rooms</span>
              <input
                type="number"
                min="0"
                required
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
              />
            </label>
          </div>

          <div className="reg-grid-2">
            <div className="reg-field">
              <span>Hotel Photo (Main Cover)</span>
              <input type="file" accept="image/*" onChange={handleMainPhotoChange} />
              {form.hotel_photo && (
                <div className="photo-preview-box">
                  <img src={form.hotel_photo} alt="Hotel preview" />
                  <button
                    type="button"
                    className="remove-photo-btn"
                    onClick={() => setForm({ ...form, hotel_photo: '' })}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            <div className="reg-field">
              <span>Hotel Room Photos (Up to 6)</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={form.room_photos.length >= 6}
                onChange={handleRoomPhotosChange}
              />
              {form.room_photos.length > 0 && (
                <div className="room-thumbs-grid">
                  {form.room_photos.map((src, idx) => (
                    <div key={`${idx}-${src.slice(0, 24)}`} className="room-thumb-item">
                      <img src={src} alt={`Room ${idx + 1}`} />
                      <button
                        type="button"
                        aria-label="Remove room photo"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            room_photos: prev.room_photos.filter((_, i) => i !== idx)
                          }))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <label className="reg-field">
            <span>Amenities &amp; Highlights</span>
            <textarea
              rows={2}
              placeholder="Pool, Free Wi-Fi, Breakfast Included, Near Airport..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </label>

          <div className="reg-actions">
            <button type="button" className="secondary-pill" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={saving || uploading} className="primary-pill">
              {uploading
                ? 'Compressing Photos...'
                : saving
                  ? 'Encrypting & Saving...'
                  : hotel?.id
                    ? 'Update Hotel'
                    : 'Register Hotel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
