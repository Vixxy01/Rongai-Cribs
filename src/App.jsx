import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const PASS_STORAGE_KEY = 'rongai_cribs_tenant_pass_v1';
const DEFAULT_CENTER = { lat: -1.3964, lng: 36.7595 };

const UNIT_TYPES = [
  'Single Room',
  'Bedsitter',
  'Studio',
  '1 Bedroom',
  '2 Bedroom',
  '3 Bedroom',
  '4 Bedroom+',
];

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

  const [selectedId, setSelectedId] = useState(null);
  const [mediaTab, setMediaTab] = useState('map');
  const [showForm, setShowForm] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');
  const [coordError, setCoordError] = useState('');
  const [directOnly, setDirectOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState('All');
  const [maxRent, setMaxRent] = useState('');

  const [payModal, setPayModal] = useState(null);
  const [mpesaPhone, setMpesaPhone] = useState('07');
  const [payStatus, setPayStatus] = useState('');

  const [form, setForm] = useState({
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
  });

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
      setListings(data || []);
      if (!selectedId && data && data.length > 0) {
        setSelectedId(data[0].id);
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

  const filteredListings = listings.filter((item) => {
    if (typeFilter !== 'All' && item.type !== typeFilter) return false;
    if (directOnly && !(item.meter || '').includes('Direct')) return false;
    if (maxRent && item.rent > Number(maxRent)) return false;
    return true;
  });

  const selected =
    listings.find((item) => item.id === selectedId) ||
    filteredListings[0] ||
    listings[0];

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

  const handleAdd = async (e) => {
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
      let photoUrl = '';
      let videoUrl = '';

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
        internet: 'Fiber Ready',
        phone: form.phone.trim() || '07XX XXX XXX',
        lat: coords.lat,
        lng: coords.lng,
        maps_url: form.mapsUrl.trim(),
        photo_url: photoUrl,
        video_url: videoUrl,
        landlord_paid: false,
      };

      const { data, error } = await supabase
        .from('listings')
        .insert([payload])
        .select()
        .single();

      if (error) throw error;

      setListings((prev) => [data, ...prev]);
      setSelectedId(data.id);
      setMediaTab(videoUrl ? 'video' : photoUrl ? 'photo' : 'map');
      setShowForm(false);
      setGpsStatus('');

      const shouldPay = form.payNow;
      setForm({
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
      });

      if (shouldPay) {
        setPayModal({
          kind: 'landlord',
          listingId: data.id,
          amount: 500,
          label: `Landlord Vacancy Listing — ${data.name}`,
        });
        setPayStatus('');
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
    const cleaned = mpesaPhone.replace(/\s/g, '');
    if (cleaned.length < 9) {
      setPayStatus('Enter a valid Kenyan mobile number.');
      return;
    }
    setPayStatus('STK Push sent (demo)... confirming payment');

    setTimeout(async () => {
      if (payModal.kind === 'tenant') {
        setHasTenantPass(true);
      } else if (payModal.kind === 'landlord' && payModal.listingId) {
        const { error } = await supabase
          .from('listings')
          .update({ landlord_paid: true })
          .eq('id', payModal.listingId);

        if (!error) {
          setListings((prev) =>
            prev.map((item) =>
              item.id === payModal.listingId ? { ...item, landlord_paid: true } : item
            )
          );
        }
      }
      setPayStatus('Payment confirmed (simulated).');
      setTimeout(() => {
        setPayModal(null);
        setPayStatus('');
      }, 700);
    }, 900);
  };

  const coordsLabel = selected
    ? `${Number(selected.lat).toFixed(5)}, ${Number(selected.lng).toFixed(5)}`
    : '';
  const mapEmbedUrl = selected
    ? `https://maps.google.com/maps?q=${selected.lat},${selected.lng}&z=18&output=embed`
    : '';
  const directionsUrl = selected
    ? `https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`
    : '';
  const streetViewUrl = selected
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${selected.lat},${selected.lng}`
    : '';

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', background: '#0f172a', color: '#f8fafc', minHeight: '100vh', padding: '16px' }}>
      <div style={{ maxWidth: '1120px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '24px', color: '#38bdf8' }}>Rongai Cribs (Live DB)</h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#94a3b8' }}>
            Connected to Supabase &bull; Photos &amp; walkthrough videos saved to the cloud
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {hasTenantPass ? (
            <span style={{ background: '#064e3b', color: '#6ee7b7', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700 }}>
              Tenant Pass Active
            </span>
          ) : (
            <button
              onClick={() => {
                setPayModal({ kind: 'tenant', amount: 100, label: 'Tenant Hunting Pass (30 Days)' });
                setPayStatus('');
              }}
              style={{ background: '#f59e0b', color: '#0f172a', border: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', fontSize: '13px' }}
            >
              Unlock Contacts — KSh 100
            </button>
          )}
          <button
            onClick={() => setShowForm(!showForm)}
            style={{ background: '#10b981', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
          >
            {showForm ? 'Cancel' : '+ Landlord: List Vacant House'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ maxWidth: '1120px', margin: '0 auto 12px', background: '#450a0a', color: '#fca5a5', padding: '10px 12px', borderRadius: '8px', fontSize: '13px' }}>
          {errorMsg}
        </div>
      )}

      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'center' }}>
          {['All', ...UNIT_TYPES].map((type) => (
            <button
              key={type}
              onClick={() => setTypeFilter(type)}
              style={{
                background: typeFilter === type ? '#38bdf8' : '#1e293b',
                color: typeFilter === type ? '#0f172a' : '#e2e8f0',
                border: '1px solid #334155',
                padding: '6px 12px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {type}
            </button>
          ))}
          <button
            onClick={() => setDirectOnly(!directOnly)}
            style={{
              background: directOnly ? '#0284c7' : '#1e293b',
              color: '#fff',
              border: '1px solid #334155',
              padding: '6px 12px',
              borderRadius: '999px',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            {directOnly ? 'Direct KPLC Only ✓' : 'Direct KPLC Only'}
          </button>
          <input
            type="number"
            placeholder="Max rent (KSh)"
            value={maxRent}
            onChange={(e) => setMaxRent(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: '999px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontSize: '12px', width: '140px' }}
          />
        </div>

        {showForm && (
          <form onSubmit={handleAdd} style={{ background: '#1e293b', padding: '16px', borderRadius: '12px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
            <input placeholder="Apartment Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <input placeholder="Area / Landmark" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }}>
              {UNIT_TYPES.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <input type="number" min="0" placeholder="Units Left" value={form.unitsLeft} onChange={(e) => setForm({ ...form, unitsLeft: e.target.value })} required style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <input placeholder="Availability (e.g. Ready Jan 1)" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <input type="number" placeholder="Monthly Rent (KSh)" value={form.rent} onChange={(e) => setForm({ ...form, rent: e.target.value })} required style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <select value={form.meter} onChange={(e) => setForm({ ...form, meter: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }}>
              <option>Direct KPLC Token</option>
              <option>Sub-meter (Check rate)</option>
            </select>
            <input placeholder="Caretaker Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <input placeholder="Latitude" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <input placeholder="Longitude" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />
            <input placeholder="Optional Google Maps URL" value={form.mapsUrl} onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })} style={{ padding: '10px', borderRadius: '6px', border: '1px solid #334155', background: '#0f172a', color: '#fff' }} />

            <label style={{ background: '#0f172a', border: '1px dashed #475569', padding: '10px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>
              Room Photo (JPG/PNG)
              <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, photoFile: e.target.files?.[0] || null })} style={{ display: 'block', marginTop: '6px', fontSize: '11px' }} />
            </label>

            <label style={{ background: '#0f172a', border: '1px dashed #475569', padding: '10px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>
              Walkthrough Video (MP4/MOV)
              <input type="file" accept="video/*" onChange={(e) => setForm({ ...form, videoFile: e.target.files?.[0] || null })} style={{ display: 'block', marginTop: '6px', fontSize: '11px' }} />
            </label>

            <div style={{ display: 'flex', gap: '10px', gridColumn: '1 / -1', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" onClick={handleUseGps} style={{ background: '#334155', color: '#fff', border: 'none', padding: '10px 14px', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}>
                Use Current GPS
              </button>
              <label style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '12px', color: '#cbd5e1' }}>
                <input type="checkbox" checked={form.payNow} onChange={(e) => setForm({ ...form, payNow: e.target.checked })} />
                Trigger KSh 500 Landlord M-Pesa prompt on publish
              </label>
              <button type="submit" disabled={saving} style={{ background: '#38bdf8', color: '#0f172a', border: 'none', padding: '10px 18px', borderRadius: '6px', fontWeight: 700, cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Uploading & Saving...' : 'Publish Vacancy'}
              </button>
              {gpsStatus && <span style={{ fontSize: '12px', color: '#34d399' }}>{gpsStatus}</span>}
              {coordError && <span style={{ fontSize: '12px', color: '#f87171' }}>{coordError}</span>}
            </div>
          </form>
        )}

        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>Loading listings from Supabase...</div>
        ) : listings.length === 0 ? (
          <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '12px', padding: '32px', textAlign: 'center' }}>
            <h3 style={{ margin: '0 0 8px' }}>No listings in the cloud database yet</h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#94a3b8' }}>
              Click <strong>+ Landlord: List Vacant House</strong> above to publish your first real Rongai listing!
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: '16px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredListings.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  style={{
                    background: selected?.id === item.id ? '#1e3a5f' : '#1e293b',
                    border: selected?.id === item.id ? '2px solid #38bdf8' : '1px solid #334155',
                    padding: '14px',
                    borderRadius: '10px',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '16px' }}>{item.name}</h3>
                    <span style={{ color: '#34d399', fontWeight: 700 }}>KSh {Number(item.rent).toLocaleString()}</span>
                  </div>
                  <p style={{ margin: '4px 0 8px', fontSize: '12px', color: '#94a3b8' }}>
                    {item.area} &bull; {item.availability}
                  </p>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', fontSize: '11px' }}>
                    <span style={{ background: '#0f172a', padding: '3px 8px', borderRadius: '999px', color: '#38bdf8', fontWeight: 600 }}>
                      {item.type}
                    </span>
                    <span style={{ background: '#0f172a', padding: '3px 8px', borderRadius: '999px', color: item.units_left > 0 ? '#34d399' : '#f87171', fontWeight: 600 }}>
                      {item.units_left > 0 ? `${item.units_left} left` : 'Full'}
                    </span>
                    <span style={{ background: '#0f172a', padding: '3px 8px', borderRadius: '999px', color: item.landlord_paid ? '#a7f3d0' : '#fcd34d' }}>
                      {item.landlord_paid ? 'Featured (Paid)' : 'Unpaid Draft'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {selected && (
              <div style={{ background: '#1e293b', borderRadius: '12px', overflow: 'hidden', border: '1px solid #334155', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', borderBottom: '1px solid #334155', background: '#0f172a' }}>
                  {[
                    { key: 'map', label: 'Map' },
                    { key: 'photo', label: selected.photo_url ? 'Room Photo ✓' : 'Room Photo' },
                    { key: 'video', label: selected.video_url ? 'Walkthrough Video ✓' : 'Walkthrough Video' },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setMediaTab(tab.key)}
                      style={{
                        flex: 1,
                        padding: '10px',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 700,
                        fontSize: '12px',
                        background: mediaTab === tab.key ? '#1e293b' : 'transparent',
                        color: mediaTab === tab.key ? '#38bdf8' : '#94a3b8',
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {mediaTab === 'map' && (
                  <iframe title="Rongai Coordinate Map" width="100%" height="320" style={{ border: 0 }} loading="lazy" src={mapEmbedUrl} />
                )}

                {mediaTab === 'photo' && (
                  <div style={{ height: '320px', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {selected.photo_url ? (
                      <img src={selected.photo_url} alt={selected.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ color: '#94a3b8', fontSize: '13px' }}>No room photo uploaded yet for this listing.</span>
                    )}
                  </div>
                )}

                {mediaTab === 'video' && (
                  <div style={{ height: '320px', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}>
                    {selected.video_url ? (
                      <video src={selected.video_url} controls style={{ width: '100%', maxHeight: '100%', borderRadius: '8px' }} />
                    ) : (
                      <span style={{ color: '#94a3b8', fontSize: '13px', textAlign: 'center' }}>
                        No walkthrough video uploaded for this listing.
                      </span>
                    )}
                  </div>
                )}

                <div style={{ padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    <h2 style={{ margin: 0, fontSize: '18px' }}>{selected.name}</h2>
                    <span style={{ background: '#0f172a', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', color: selected.units_left > 0 ? '#34d399' : '#f87171', fontWeight: 700 }}>
                      {selected.type} &bull; {selected.units_left > 0 ? `${selected.units_left} left` : 'Full'}
                    </span>
                  </div>
                  <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#94a3b8' }}>
                    Coords: <code>{coordsLabel}</code> &bull; {selected.meter} &bull; {selected.water}
                  </p>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '12px' }}>
                    <button onClick={() => handleAdjustUnits(selected.id, -1)} style={{ background: '#334155', color: '#fff', border: 'none', padding: '5px 10px', borderRadius: '6px', cursor: 'pointer', fontWeight: 700 }}>
                      -1 Unit
                    </button>
                    <button onClick={() => handleAdjustUnits(selected.id, 1)} style={{ background: '#334155', color: '#fff', border: 'none', padding: '5px 10px', borderRadius: '6px', cursor: 'pointer', fontWeight: 700 }}>
                      +1 Unit
                    </button>
                    {!selected.landlord_paid && (
                      <button
                        onClick={() => {
                          setPayModal({ kind: 'landlord', listingId: selected.id, amount: 500, label: `Landlord Vacancy Listing — ${selected.name}` });
                          setPayStatus('');
                        }}
                        style={{ background: '#10b981', color: '#fff', border: 'none', padding: '5px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: 700, fontSize: '12px' }}
                      >
                        Pay KSh 500 to Feature
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <a href={directionsUrl} target="_blank" rel="noreferrer" style={{ background: '#10b981', color: '#fff', textDecoration: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 700, fontSize: '13px' }}>
                      Directions
                    </a>
                    <a href={streetViewUrl} target="_blank" rel="noreferrer" style={{ background: '#38bdf8', color: '#0f172a', textDecoration: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 700, fontSize: '13px' }}>
                      Street View (Google Car)
                    </a>
                    {hasTenantPass ? (
                      <a href={`tel:${(selected.phone || '').replace(/\s/g, '')}`} style={{ background: '#334155', color: '#fff', textDecoration: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 600, fontSize: '13px' }}>
                        Call: {selected.phone}
                      </a>
                    ) : (
                      <button
                        onClick={() => {
                          setPayModal({ kind: 'tenant', amount: 100, label: 'Tenant Hunting Pass (30 Days)' });
                          setPayStatus('');
                        }}
                        style={{ background: '#f59e0b', color: '#0f172a', border: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
                      >
                        Unlock {maskPhone(selected.phone)} (KSh 100)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {payModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 50 }}>
          <form onSubmit={handleConfirmPayment} style={{ background: '#1e293b', border: '1px solid #475569', borderRadius: '12px', padding: '20px', maxWidth: '380px', width: '100%' }}>
            <h3 style={{ margin: '0 0 6px', color: '#34d399' }}>M-Pesa STK Push (Demo)</h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1' }}>
              {payModal.label} — <strong>KSh {payModal.amount}</strong>
            </p>
            <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>
              Safaricom Number
            </label>
            <input
              value={mpesaPhone}
              onChange={(e) => setMpesaPhone(e.target.value)}
              placeholder="07XXXXXXXX"
              required
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#fff', marginBottom: '12px' }}
            />
            {payStatus && <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#fde68a' }}>{payStatus}</p>}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setPayModal(null)} style={{ background: '#334155', color: '#fff', border: 'none', padding: '9px 14px', borderRadius: '8px', cursor: 'pointer' }}>
                Cancel
              </button>
              <button type="submit" style={{ background: '#10b981', color: '#fff', border: 'none', padding: '9px 16px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
                Simulate Payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
