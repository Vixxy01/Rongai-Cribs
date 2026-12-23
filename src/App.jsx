import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const PASS_STORAGE_KEY = 'rongai_cribs_tenant_pass_v1';
const ADMIN_UNLOCK_KEY = 'rongai_cribs_admin_unlocked_v1';
const DEFAULT_CENTER = { lat: -1.3964, lng: 36.7595 };

const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '';
const ADMIN_PIN = import.meta.env.VITE_ADMIN_PIN || '';

const UNIT_TYPES = [
  'Single Room',
  'Bedsitter',
  'Studio',
  '1 Bedroom',
  '2 Bedroom',
  '3 Bedroom',
  '4 Bedroom+',
];

const EMPTY_FORM = {
  name: '',
  area: '',
  type: 'Bedsitter',
  unitsLeft: '1',
  availability: 'Ready Jan 1',
  rent: '',
  meter: 'Direct KPLC Token',
  water: 'Borehole 24/7',
  phone: '',
  lat: String(DEFAULT_CENTER.lat),
  lng: String(DEFAULT_CENTER.lng),
  mapsUrl: '',
  photoFile: null,
  videoFile: null,
  payNow: true,
};

function parseCoordsFromInput(rawLat, rawLng, mapsUrl) {
  const latNum = Number(rawLat);
  const lngNum = Number(rawLng);
  if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
    return { lat: latNum, lng: lngNum };
  }
  if (mapsUrl) {
    const match = mapsUrl.match(/[@?&](?:q=|ll=)?(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (match) {
      return { lat: Number(match[1]), lng: Number(match[2]) };
    }
  }
  return null;
}

function maskPhone(phone) {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 6) return '07XX ••• XXX';
  return `${digits.slice(0, 4)} ••• ${digits.slice(-3)}`;
}

function buildWhatsAppUrl(phone, listing) {
  let digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = `254${digits.slice(1)}`;
  } else if (digits.length === 9 && digits.startsWith('7')) {
    digits = `254${digits}`;
  }
  const text = encodeURIComponent(
    `Hi, I saw ${listing.name} (${listing.type}, KSh ${Number(listing.rent).toLocaleString()}/mo) on Rongai Cribs. Is it still available for viewing?`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

async function uploadMedia(file, folder) {
  const ext = file.name.split('.').pop();
  const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  const { error } = await supabase.storage
    .from('listing-media')
    .upload(filePath, file, { cacheControl: '3600', upsert: false });

  if (error) throw error;

  const { data } = supabase.storage.from('listing-media').getPublicUrl(filePath);
  return data.publicUrl;
}

const inputStyle = {
  padding: '11px 12px',
  borderRadius: '10px',
  border: '1px solid #334155',
  background: '#0b1220',
  color: '#f8fafc',
  fontSize: '14px',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};

export default function App() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [hasTenantPass, setHasTenantPass] = useState(() => {
    try {
      return localStorage.getItem(PASS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_UNLOCK_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [detailListingId, setDetailListingId] = useState(null);
  const [mediaTab, setMediaTab] = useState('photo');
  const [showForm, setShowForm] = useState(false);
  const [editingListing, setEditingListing] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [coordError, setCoordError] = useState('');
  const [directOnly, setDirectOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState('All');
  const [maxRent, setMaxRent] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [payModal, setPayModal] = useState(null);
  const [payerEmail, setPayerEmail] = useState('');
  const [payStatus, setPayStatus] = useState('');

  const [pinModal, setPinModal] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [form, setForm] = useState(EMPTY_FORM);

  const fetchListings = async () => {
    setLoading(true);
    setErrorMsg('');
    const { data, error } = await supabase
      .from('listings')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setErrorMsg(`Could not load listings: ${error.message}`);
    } else {
      const rows = data || [];
      setListings(rows);

      // Deep-link: auto-open ?house=<id> if shared
      const params = new URLSearchParams(window.location.search);
      const sharedId = params.get('house');
      if (sharedId) {
        const match = rows.find((item) => String(item.id) === String(sharedId));
        if (match) {
          setDetailListingId(match.id);
          setMediaTab(match.photo_url ? 'photo' : match.video_url ? 'video' : 'map');
        }
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchListings();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PASS_STORAGE_KEY, String(hasTenantPass));
    } catch {
      // Ignore
    }
  }, [hasTenantPass]);

  useEffect(() => {
    if (!detailListingId && !payModal && !pinModal) return;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (pinModal) {
        setPinModal(null);
      } else if (payModal) {
        setPayModal(null);
      } else {
        setDetailListingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailListingId, payModal, pinModal]);

  const filteredListings = listings.filter((item) => {
    if (typeFilter !== 'All' && item.type !== typeFilter) return false;
    if (directOnly && !(item.meter || '').includes('Direct')) return false;
    if (maxRent && item.rent > Number(maxRent)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const haystack = `${item.name || ''} ${item.area || ''} ${item.type || ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const detailListing = listings.find((item) => item.id === detailListingId) || null;

  const openDetailModal = (item) => {
    setDetailListingId(item.id);
    setCopiedLink(false);
    setMediaTab(item.photo_url ? 'photo' : item.video_url ? 'video' : 'map');
  };

  const handleCopyShareLink = async (item) => {
    const shareUrl = `${window.location.origin}/?house=${encodeURIComponent(item.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.prompt('Copy this share link:', shareUrl);
    }
  };

  const requireAdmin = (action) => {
    if (!ADMIN_PIN || isAdminUnlocked) {
      action();
      return;
    }
    setPinInput('');
    setPinError('');
    setPinModal({ action });
  };

  const handleVerifyPin = (e) => {
    e.preventDefault();
    if (pinInput.trim() === String(ADMIN_PIN).trim()) {
      setIsAdminUnlocked(true);
      try {
        sessionStorage.setItem(ADMIN_UNLOCK_KEY, 'true');
      } catch {
        // Ignore
      }
      const nextAction = pinModal?.action;
      setPinModal(null);
      setPinInput('');
      setPinError('');
      if (nextAction) nextAction();
    } else {
      setPinError('Incorrect Admin PIN. Try again.');
    }
  };

  const openEditForm = (item) => {
    setEditingListing(item);
    setForm({
      name: item.name || '',
      area: item.area || '',
      type: item.type || 'Bedsitter',
      unitsLeft: String(item.units_left ?? 1),
      availability: item.availability || 'Ready Now',
      rent: String(item.rent ?? ''),
      meter: item.meter || 'Direct KPLC Token',
      water: item.water || 'Borehole 24/7',
      phone: item.phone || '',
      lat: String(item.lat ?? DEFAULT_CENTER.lat),
      lng: String(item.lng ?? DEFAULT_CENTER.lng),
      mapsUrl: item.maps_url || '',
      photoFile: null,
      videoFile: null,
      payNow: false,
    });
    setCoordError('');
    setGpsStatus('');
    setDetailListingId(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingListing(null);
    setForm(EMPTY_FORM);
    setCoordError('');
    setGpsStatus('');
  };

  const handleUseGps = () => {
    setCoordError('');
    if (!navigator.geolocation) {
      setCoordError('GPS is not supported in this browser.');
      return;
    }
    setGpsStatus('Fetching gate coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setGpsStatus('Pinned to your current GPS location.');
      },
      () => {
        setGpsStatus('');
        setCoordError('Could not read GPS. Paste a Google Maps link or lat/lng manually.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    setCoordError('');
    setErrorMsg('');
    if (!form.name.trim() || !form.rent) return;

    const coords = parseCoordsFromInput(form.lat, form.lng, form.mapsUrl);
    if (!coords) {
      setCoordError('Enter valid Latitude & Longitude (or a Google Maps URL containing coordinates).');
      return;
    }

    setSaving(true);
    try {
      let photoUrl = editingListing ? editingListing.photo_url || '' : '';
      let videoUrl = editingListing ? editingListing.video_url || '' : '';

      if (form.photoFile) {
        photoUrl = await uploadMedia(form.photoFile, 'photos');
      }
      if (form.videoFile) {
        videoUrl = await uploadMedia(form.videoFile, 'videos');
      }

      const payload = {
        name: form.name.trim(),
        area: form.area.trim() || 'Ongata Rongai',
        type: form.type,
        units_left: Math.max(0, Number(form.unitsLeft) || 0),
        availability: form.availability.trim() || 'Ready Now',
        rent: Number(form.rent),
        meter: form.meter,
        water: form.water,
        internet: editingListing?.internet || 'Fiber Ready',
        phone: form.phone.trim() || '07XX XXX XXX',
        lat: coords.lat,
        lng: coords.lng,
        maps_url: form.mapsUrl.trim(),
        photo_url: photoUrl,
        video_url: videoUrl,
      };

      if (editingListing) {
        const { data, error } = await supabase
          .from('listings')
          .update(payload)
          .eq('id', editingListing.id)
          .select()
          .single();

        if (error) throw error;

        setListings((prev) =>
          prev.map((item) => (item.id === editingListing.id ? data : item))
        );
        setDetailListingId(data.id);
        setMediaTab(form.videoFile ? 'video' : form.photoFile ? 'photo' : mediaTab);
        closeForm();
      } else {
        const { data, error } = await supabase
          .from('listings')
          .insert([{ ...payload, landlord_paid: false }])
          .select()
          .single();

        if (error) throw error;

        setListings((prev) => [data, ...prev]);
        setDetailListingId(data.id);
        setMediaTab(videoUrl ? 'video' : photoUrl ? 'photo' : 'map');

        const shouldPay = form.payNow;
        closeForm();

        if (shouldPay) {
          setPayModal({
            kind: 'landlord',
            listingId: data.id,
            amount: 500,
            label: `Landlord Vacancy Listing — ${data.name}`,
          });
          setPayStatus('');
        }
      }
    } catch (err) {
      setErrorMsg(`Failed to save listing: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustUnits = async (id, delta) => {
    const target = listings.find((item) => item.id === id);
    if (!target) return;
    const nextUnits = Math.max(0, (target.units_left ?? 0) + delta);

    setListings((prev) =>
      prev.map((item) => (item.id === id ? { ...item, units_left: nextUnits } : item))
    );

    const { error } = await supabase
      .from('listings')
      .update({ units_left: nextUnits })
      .eq('id', id);

    if (error) {
      setErrorMsg(`Could not update units: ${error.message}`);
      fetchListings();
    }
  };

  const handleConfirmPayment = async (e) => {
    e.preventDefault();
    const email = payerEmail.trim();
    if (!email || !email.includes('@')) {
      setPayStatus('Enter a valid email address for your payment receipt.');
      return;
    }
    if (!PAYSTACK_PUBLIC_KEY) {
      setPayStatus('Missing VITE_PAYSTACK_PUBLIC_KEY in environment variables.');
      return;
    }
    if (!window.PaystackPop) {
      setPayStatus('Paystack checkout script failed to load. Refresh and try again.');
      return;
    }

    setPayStatus('Opening Paystack M-Pesa checkout...');

    const handler = window.PaystackPop.setup({
      key: PAYSTACK_PUBLIC_KEY,
      email,
      amount: payModal.amount * 100,
      currency: 'KES',
      channels: ['mobile_money', 'card'],
      ref: `RC_${payModal.kind.toUpperCase()}_${Date.now()}`,
      metadata: {
        custom_fields: [
          {
            display_name: 'Payment Purpose',
            variable_name: 'purpose',
            value: payModal.label,
          },
        ],
      },
            callback: (response) => {
        setPayStatus(`Payment verified (${response.reference}). Updating...`);
        if (payModal.kind === 'tenant') {
          setHasTenantPass(true);
          setPayStatus('Payment confirmed!');
          setTimeout(() => {
            setPayModal(null);
            setPayStatus('');
          }, 900);
        } else if (payModal.kind === 'landlord' && payModal.listingId) {
          supabase
            .from('listings')
            .update({ landlord_paid: true })
            .eq('id', payModal.listingId)
            .then(({ error }) => {
              if (!error) {
                setListings((prev) =>
                  prev.map((item) =>
                    item.id === payModal.listingId ? { ...item, landlord_paid: true } : item
                  )
                );
              }
              setPayStatus('Payment confirmed!');
              setTimeout(() => {
                setPayModal(null);
                setPayStatus('');
              }, 900);
            });
        }
      },

      onClose: () => {
        setPayStatus('Checkout closed before payment was completed.');
      },
    });

    handler.openIframe();
  };

  const detailCoordsLabel = detailListing
    ? `${Number(detailListing.lat).toFixed(5)}, ${Number(detailListing.lng).toFixed(5)}`
    : '';
  const detailMapEmbedUrl = detailListing
    ? `https://maps.google.com/maps?q=${detailListing.lat},${detailListing.lng}&z=18&output=embed`
    : '';
  const detailDirectionsUrl = detailListing
    ? `https://www.google.com/maps/dir/?api=1&destination=${detailListing.lat},${detailListing.lng}`
    : '';
  const detailStreetViewUrl = detailListing
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${detailListing.lat},${detailListing.lng}`
    : '';

  return (
    <div
      style={{
        fontFamily: 'system-ui, -apple-system, sans-serif',
        background: 'radial-gradient(circle at top, #172554 0%, #0b1120 42%, #070b14 100%)',
        color: '#f8fafc',
        minHeight: '100vh',
        padding: '18px 14px 48px',
      }}
    >
      <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '14px',
            flexWrap: 'wrap',
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(148, 163, 184, 0.18)',
            borderRadius: '18px',
            padding: '16px 18px',
            marginBottom: '16px',
            backdropFilter: 'blur(10px)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: '24px', letterSpacing: '-0.02em', color: '#f8fafc' }}>
                Rongai Cribs
              </h1>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#38bdf8',
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  padding: '2px 8px',
                  borderRadius: '999px',
                }}
              >
                LIVE DB
              </span>
              {isAdminUnlocked && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#fbbf24',
                    background: 'rgba(251, 191, 36, 0.12)',
                    border: '1px solid rgba(251, 191, 36, 0.3)',
                    padding: '2px 8px',
                    borderRadius: '999px',
                  }}
                >
                  ADMIN
                </span>
              )}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#94a3b8' }}>
              Direct-to-landlord houses in Ongata Rongai. Tap any house for photos, video &amp; gate map.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            {hasTenantPass ? (
              <span
                style={{
                  background: 'rgba(16, 185, 129, 0.14)',
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                  color: '#6ee7b7',
                  padding: '9px 13px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: 700,
                }}
              >
                Tenant Pass Active
              </span>
            ) : (
              <button
                onClick={() => {
                  setPayModal({ kind: 'tenant', amount: 100, label: 'Tenant Hunting Pass (30 Days)' });
                  setPayStatus('');
                }}
                style={{
                  background: '#f59e0b',
                  color: '#0f172a',
                  border: 'none',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                Unlock Contacts · KSh 100
              </button>
            )}
            <button
              onClick={() => (showForm ? closeForm() : setShowForm(true))}
              style={{
                background: showForm ? '#334155' : '#10b981',
                color: '#fff',
                border: 'none',
                padding: '10px 16px',
                borderRadius: '10px',
                fontWeight: 700,
                cursor: 'pointer',
                fontSize: '13px',
              }}
            >
              {showForm ? 'Close Form' : '+ List Vacant House'}
            </button>
          </div>
        </header>

        {errorMsg && (
          <div
            style={{
              background: '#450a0a',
              border: '1px solid #991b1b',
              color: '#fca5a5',
              padding: '12px 14px',
              borderRadius: '12px',
              fontSize: '13px',
              marginBottom: '14px',
            }}
          >
            {errorMsg}
          </div>
        )}

        <section
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '18px',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            placeholder="Search area or apartment..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: '8px 14px',
              borderRadius: '999px',
              border: '1px solid #334155',
              background: 'rgba(30, 41, 59, 0.9)',
              color: '#fff',
              fontSize: '13px',
              minWidth: '210px',
              flex: '1 1 210px',
              maxWidth: '300px',
              outline: 'none',
            }}
          />
          {['All', ...UNIT_TYPES].map((type) => {
            const active = typeFilter === type;
            return (
              <button
                key={type}
                onClick={() => setTypeFilter(type)}
                style={{
                  background: active ? '#38bdf8' : 'rgba(30, 41, 59, 0.85)',
                  color: active ? '#0b1120' : '#e2e8f0',
                  border: active ? '1px solid #7dd3fc' : '1px solid #334155',
                  padding: '7px 13px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {type}
              </button>
            );
          })}
          <button
            onClick={() => setDirectOnly(!directOnly)}
            style={{
              background: directOnly ? '#0284c7' : 'rgba(30, 41, 59, 0.85)',
              color: '#fff',
              border: '1px solid #334155',
              padding: '7px 13px',
              borderRadius: '999px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {directOnly ? 'Direct KPLC ✓' : 'Direct KPLC Only'}
          </button>
          <input
            type="number"
            placeholder="Max rent (KSh)"
            value={maxRent}
            onChange={(e) => setMaxRent(e.target.value)}
            style={{
              padding: '7px 13px',
              borderRadius: '999px',
              border: '1px solid #334155',
              background: 'rgba(30, 41, 59, 0.85)',
              color: '#fff',
              fontSize: '12px',
              width: '145px',
              outline: 'none',
            }}
          />
        </section>

        {showForm && (
          <form
            onSubmit={handleSubmitForm}
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              padding: '18px',
              borderRadius: '16px',
              marginBottom: '20px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '12px',
            }}
          >
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', color: '#38bdf8' }}>
                {editingListing ? `Edit Listing: ${editingListing.name}` : 'Publish New Vacant House'}
              </h3>
              <button type="button" onClick={closeForm} style={{ background: 'transparent', color: '#94a3b8', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
                Cancel
              </button>
            </div>

            <input placeholder="Apartment Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required style={inputStyle} />
            <input placeholder="Area / Landmark" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} style={inputStyle} />
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} style={inputStyle}>
              {UNIT_TYPES.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
            <input type="number" min="0" placeholder="Units Left" value={form.unitsLeft} onChange={(e) => setForm({ ...form, unitsLeft: e.target.value })} required style={inputStyle} />
            <input placeholder="Availability (e.g. Ready Jan 1)" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} style={inputStyle} />
            <input type="number" placeholder="Monthly Rent (KSh)" value={form.rent} onChange={(e) => setForm({ ...form, rent: e.target.value })} required style={inputStyle} />
            <select value={form.meter} onChange={(e) => setForm({ ...form, meter: e.target.value })} style={inputStyle}>
              <option>Direct KPLC Token</option>
              <option>Sub-meter (Check rate)</option>
            </select>
            <input placeholder="Caretaker Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={inputStyle} />
            <input placeholder="Latitude" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} style={inputStyle} />
            <input placeholder="Longitude" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} style={inputStyle} />
            <input placeholder="Optional Google Maps URL" value={form.mapsUrl} onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })} style={inputStyle} />

            <label style={{ background: '#0b1220', border: '1px dashed #475569', padding: '11px 12px', borderRadius: '10px', fontSize: '12px', cursor: 'pointer', color: '#cbd5e1' }}>
              {editingListing?.photo_url ? 'Replace Room Photo (optional)' : 'Room Photo (JPG/PNG)'}
              <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, photoFile: e.target.files?.[0] || null })} style={{ display: 'block', marginTop: '6px', fontSize: '11px' }} />
            </label>

            <label style={{ background: '#0b1220', border: '1px dashed #475569', padding: '11px 12px', borderRadius: '10px', fontSize: '12px', cursor: 'pointer', color: '#cbd5e1' }}>
              {editingListing?.video_url ? 'Replace Walkthrough Video (optional)' : 'Walkthrough Video (MP4/MOV)'}
              <input type="file" accept="video/*" onChange={(e) => setForm({ ...form, videoFile: e.target.files?.[0] || null })} style={{ display: 'block', marginTop: '6px', fontSize: '11px' }} />
            </label>

            <div style={{ display: 'flex', gap: '10px', gridColumn: '1 / -1', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" onClick={handleUseGps} style={{ background: '#334155', color: '#fff', border: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 600, cursor: 'pointer' }}>
                Use Current GPS
              </button>
              {!editingListing && (
                <label style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '12px', color: '#cbd5e1' }}>
                  <input type="checkbox" checked={form.payNow} onChange={(e) => setForm({ ...form, payNow: e.target.checked })} />
                  Open KSh 500 Paystack M-Pesa prompt on publish
                </label>
              )}
              <button type="submit" disabled={saving} style={{ background: '#38bdf8', color: '#0f172a', border: 'none', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Uploading & Saving...' : editingListing ? 'Save Changes' : 'Publish Vacancy'}
              </button>
              {gpsStatus && <span style={{ fontSize: '12px', color: '#34d399' }}>{gpsStatus}</span>}
              {coordError && <span style={{ fontSize: '12px', color: '#f87171' }}>{coordError}</span>}
            </div>
          </form>
        )}

        {loading ? (
          <div style={{ padding: '48px 16px', textAlign: 'center', color: '#94a3b8' }}>
            Loading listings from Supabase...
          </div>
        ) : filteredListings.length === 0 ? (
          <div
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '16px',
              padding: '36px 20px',
              textAlign: 'center',
            }}
          >
            <h3 style={{ margin: '0 0 8px' }}>No matching houses right now</h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>
              Try clearing your filters or click <strong>+ List Vacant House</strong> to add a new unit.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: '16px',
            }}
          >
            {filteredListings.map((item) => {
              const hasPhoto = Boolean(item.photo_url);
              const hasVideo = Boolean(item.video_url);
              return (
                <article
                  key={item.id}
                  onClick={() => openDetailModal(item)}
                  style={{
                    background: 'rgba(15, 23, 42, 0.92)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    borderRadius: '16px',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 12px 28px rgba(0, 0, 0, 0.28)',
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      height: '176px',
                      background: hasPhoto
                        ? '#0b1220'
                        : 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {hasPhoto ? (
                      <img
                        src={item.photo_url}
                        alt={item.name}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <div style={{ textAlign: 'center', padding: '16px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#38bdf8', letterSpacing: '0.04em' }}>
                          GATE MAP &amp; DETAILS
                        </div>
                        <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                          Tap to open full tour
                        </div>
                      </div>
                    )}

                    <div
                      style={{
                        position: 'absolute',
                        top: '10px',
                        left: '10px',
                        display: 'flex',
                        gap: '6px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          background: 'rgba(2, 6, 23, 0.8)',
                          color: item.units_left > 0 ? '#34d399' : '#f87171',
                          padding: '4px 9px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backdropFilter: 'blur(6px)',
                        }}
                      >
                        {item.units_left > 0 ? `${item.units_left} left` : 'Full'}
                      </span>
                      {item.landlord_paid && (
                        <span
                          style={{
                            background: 'rgba(16, 185, 129, 0.9)',
                            color: '#06281e',
                            padding: '4px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 800,
                          }}
                        >
                          Featured
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        position: 'absolute',
                        bottom: '10px',
                        right: '10px',
                        background: 'rgba(2, 6, 23, 0.84)',
                        color: '#f8fafc',
                        padding: '4px 9px',
                        borderRadius: '8px',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      {hasVideo ? 'Photo + Video' : hasPhoto ? 'Room Photo' : 'Map Ready'}
                    </div>
                  </div>

                  <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <h2 style={{ margin: 0, fontSize: '17px', lineHeight: 1.25 }}>{item.name}</h2>
                      <span style={{ color: '#34d399', fontWeight: 800, fontSize: '15px', whiteSpace: 'nowrap' }}>
                        KSh {Number(item.rent).toLocaleString()}
                      </span>
                    </div>

                    <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8' }}>
                      {item.area} · {item.availability}
                    </p>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '4px' }}>
                      <span style={{ background: '#1e293b', color: '#7dd3fc', padding: '4px 9px', borderRadius: '8px', fontSize: '11px', fontWeight: 600 }}>
                        {item.type}
                      </span>
                      <span style={{ background: '#1e293b', color: '#cbd5e1', padding: '4px 9px', borderRadius: '8px', fontSize: '11px' }}>
                        {item.meter}
                      </span>
                      <span style={{ marginLeft: 'auto', color: '#38bdf8', fontSize: '12px', fontWeight: 700 }}>
                        View details →
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {detailListing && (
        <div
          onClick={() => setDetailListingId(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.84)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px',
            zIndex: 40,
            overflowY: 'auto',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '18px',
              width: '100%',
              maxWidth: '720px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div
              style={{
                position: 'sticky',
                top: 0,
                zIndex: 2,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
                padding: '14px 16px',
                background: 'rgba(15, 23, 42, 0.96)',
                borderBottom: '1px solid #1e293b',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '19px' }}>{detailListing.name}</h2>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#94a3b8' }}>
                  {detailListing.area} · KSh {Number(detailListing.rent).toLocaleString()}/mo
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  onClick={() => handleCopyShareLink(detailListing)}
                  style={{
                    background: '#334155',
                    color: '#f8fafc',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  {copiedLink ? 'Link Copied ✓' : 'Share Link'}
                </button>
                <button
                  onClick={() => requireAdmin(() => openEditForm(detailListing))}
                  style={{
                    background: '#0284c7',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  {isAdminUnlocked || !ADMIN_PIN ? 'Edit / Add Media' : 'Admin Edit'}
                </button>
                <button
                  onClick={() => setDetailListingId(null)}
                  style={{
                    background: '#1e293b',
                    color: '#f8fafc',
                    border: '1px solid #475569',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', borderBottom: '1px solid #1e293b', background: '#0b1220' }}>
              {[
                { key: 'photo', label: detailListing.photo_url ? 'Room Photo ✓' : 'Room Photo' },
                { key: 'video', label: detailListing.video_url ? 'Walkthrough Video ✓' : 'Walkthrough Video' },
                { key: 'map', label: 'Gate Map' },
              ].map((tab) => {
                const active = mediaTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setMediaTab(tab.key)}
                    style={{
                      flex: 1,
                      padding: '12px 10px',
                      border: 'none',
                      borderBottom: active ? '2px solid #38bdf8' : '2px solid transparent',
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '12px',
                      background: active ? '#0f172a' : 'transparent',
                      color: active ? '#38bdf8' : '#94a3b8',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {mediaTab === 'photo' && (
              <div style={{ height: '310px', background: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {detailListing.photo_url ? (
                  <img
                    src={detailListing.photo_url}
                    alt={detailListing.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span style={{ color: '#94a3b8', fontSize: '13px' }}>No room photo uploaded yet.</span>
                )}
              </div>
            )}

            {mediaTab === 'video' && (
              <div style={{ height: '310px', background: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}>
                {detailListing.video_url ? (
                  <video src={detailListing.video_url} controls playsInline style={{ width: '100%', maxHeight: '100%', borderRadius: '10px' }} />
                ) : (
                  <span style={{ color: '#94a3b8', fontSize: '13px', textAlign: 'center' }}>
                    No walkthrough video uploaded yet.
                  </span>
                )}
              </div>
            )}

            {mediaTab === 'map' && (
              <iframe
                title="Rongai Coordinate Map"
                width="100%"
                height="310"
                style={{ border: 0, display: 'block' }}
                loading="lazy"
                src={detailMapEmbedUrl}
              />
            )}

            <div style={{ padding: '18px' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                <span style={{ background: '#1e293b', color: '#38bdf8', padding: '5px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 700 }}>
                  {detailListing.type}
                </span>
                <span style={{ background: '#1e293b', color: detailListing.units_left > 0 ? '#34d399' : '#f87171', padding: '5px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 700 }}>
                  {detailListing.units_left > 0 ? `${detailListing.units_left} units left` : 'Full'}
                </span>
                <span style={{ background: '#1e293b', color: '#e2e8f0', padding: '5px 10px', borderRadius: '999px', fontSize: '12px' }}>
                  {detailListing.availability}
                </span>
              </div>

              <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#cbd5e1', lineHeight: 1.5 }}>
                <strong>Meter:</strong> {detailListing.meter} · <strong>Water:</strong> {detailListing.water}
                <br />
                <strong>Gate Coords:</strong> <code>{detailCoordsLabel}</code>
              </p>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
                <button
                  onClick={() => requireAdmin(() => handleAdjustUnits(detailListing.id, -1))}
                  style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569', padding: '7px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}
                >
                  -1 Unit
                </button>
                <button
                  onClick={() => requireAdmin(() => handleAdjustUnits(detailListing.id, 1))}
                  style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569', padding: '7px 12px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}
                >
                  +1 Unit
                </button>
                {!detailListing.landlord_paid && (
                  <button
                    onClick={() => {
                      setPayModal({
                        kind: 'landlord',
                        listingId: detailListing.id,
                        amount: 500,
                        label: `Landlord Vacancy Listing — ${detailListing.name}`,
                      });
                      setPayStatus('');
                    }}
                    style={{ background: '#10b981', color: '#fff', border: 'none', padding: '7px 13px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}
                  >
                    Pay KSh 500 to Feature
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <a
                  href={detailDirectionsUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ background: '#10b981', color: '#fff', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px' }}
                >
                  Directions
                </a>
                <a
                  href={detailStreetViewUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ background: '#38bdf8', color: '#0f172a', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px' }}
                >
                  Street View
                </a>
                {hasTenantPass ? (
                  <>
                    <a
                      href={`tel:${(detailListing.phone || '').replace(/\s/g, '')}`}
                      style={{ background: '#334155', color: '#fff', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px' }}
                    >
                      Call: {detailListing.phone}
                    </a>
                    <a
                      href={buildWhatsAppUrl(detailListing.phone, detailListing)}
                      target="_blank"
                      rel="noreferrer"
                      style={{ background: '#22c55e', color: '#052e16', textDecoration: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 800, fontSize: '13px' }}
                    >
                      WhatsApp Caretaker
                    </a>
                  </>
                ) : (
                  <button
                    onClick={() => {
                      setPayModal({ kind: 'tenant', amount: 100, label: 'Tenant Hunting Pass (30 Days)' });
                      setPayStatus('');
                    }}
                    style={{ background: '#f59e0b', color: '#0f172a', border: 'none', padding: '10px 14px', borderRadius: '10px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
                  >
                    Unlock {maskPhone(detailListing.phone)} (KSh 100)
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {payModal && (
        <div
          onClick={() => setPayModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.84)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 50,
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmPayment}
            style={{
              background: '#1e293b',
              border: '1px solid #475569',
              borderRadius: '14px',
              padding: '20px',
              maxWidth: '380px',
              width: '100%',
            }}
          >
            <h3 style={{ margin: '0 0 6px', color: '#34d399' }}>Pay with M-Pesa (Paystack)</h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1' }}>
              {payModal.label} — <strong>KSh {payModal.amount}</strong>
            </p>
            <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>
              Your Email (for M-Pesa receipt)
            </label>
            <input
              type="email"
              value={payerEmail}
              onChange={(e) => setPayerEmail(e.target.value)}
              placeholder="you@example.com"
              required
              style={{ ...inputStyle, marginBottom: '12px' }}
            />
            {payStatus && <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#fde68a' }}>{payStatus}</p>}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setPayModal(null)}
                style={{ background: '#334155', color: '#fff', border: 'none', padding: '9px 14px', borderRadius: '8px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{ background: '#10b981', color: '#fff', border: 'none', padding: '9px 16px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}
              >
                Proceed to M-Pesa
              </button>
            </div>
          </form>
        </div>
      )}

      {pinModal && (
        <div
          onClick={() => setPinModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.84)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 60,
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleVerifyPin}
            style={{
              background: '#1e293b',
              border: '1px solid #475569',
              borderRadius: '14px',
              padding: '20px',
              maxWidth: '340px',
              width: '100%',
            }}
          >
            <h3 style={{ margin: '0 0 6px', color: '#fbbf24' }}>Admin PIN Required</h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1' }}>
              Enter your 4-digit PIN to edit listings or adjust unit counts.
            </p>
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              autoFocus
              required
              style={{ ...inputStyle, marginBottom: '10px', textAlign: 'center', letterSpacing: '0.35em', fontSize: '18px' }}
            />
            {pinError && <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#f87171' }}>{pinError}</p>}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setPinModal(null)}
                style={{ background: '#334155', color: '#fff', border: 'none', padding: '9px 14px', borderRadius: '8px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                style={{ background: '#38bdf8', color: '#0f172a', border: 'none', padding: '9px 16px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}
              >
                Unlock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
